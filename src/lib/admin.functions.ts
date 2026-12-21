import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { mapProduct, type ProductRow } from "@/lib/catalog";
import { sendOrderStatusEmail } from "@/lib/email";


export function getAdminClient() {
  const url =
    process.env["SUPABASE_URL"] ||
    process.env["VITE_SUPABASE_URL"] ||
    import.meta.env["VITE_SUPABASE_URL"]!;

  // Prefer service role key (bypasses RLS for admin writes).
  // Falls back to publishable key for read-only operations.
  const key =
    process.env["SUPABASE_SERVICE_ROLE_KEY"] ||
    process.env["SUPABASE_PUBLISHABLE_KEY"] ||
    process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ||
    import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]!;

  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

// ─── Products ─────────────────────────────────────────────────────────────────

export const adminListProducts = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const supabase = getAdminClient();
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, sku, slug, name, brand, category, price, compare_at, rating, reviews_count, stock, low_stock_threshold, condition, status, badge, views, blurb, specs, created_at",
      )
      .order("created_at", { ascending: false })
      .order("name", { ascending: true });

    if (error) throw new Error(error.message);
    if (!data || data.length === 0) {
      return [];
    }
    return (data as unknown as ProductRow[]).map(mapProduct);
  } catch (err: any) {
    throw err;
  }
});

export const adminDeleteProduct = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    try {
      const supabase = getAdminClient();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id);
      let query = supabase.from("products").delete();
      query = isUuid ? query.eq("id", data.id) : query.eq("sku", data.id);
      const { error } = await query;
      if (error) throw new Error(error.message);
    } catch (err: any) {
      throw err;
    }
    return { ok: true };
  });

export const adminGetProduct = createServerFn({ method: "GET" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data: { id } }) => {
    try {
      const supabase = getAdminClient();
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      let query = supabase.from("products").select("*");
      query = isUuid ? query.eq("id", id) : query.eq("sku", id);
      const { data, error } = await query.maybeSingle();

      if (error) {
        console.error("[adminGetProduct] Error:", error.message);
        throw new Error(error.message);
      }
      if (!data) throw new Error("Product not found");
      return mapProduct(data as unknown as ProductRow);
    } catch (err: any) {
      console.error("[adminGetProduct] Catch Error:", err.message);
      throw err;
    }
  });

export const adminUpdateProduct = createServerFn({ method: "POST" })
  .validator((data: { 
    id: string; 
    name?: string | undefined;
    brand?: string | undefined;
    category?: string | undefined;
    price?: number | undefined; 
    compare_at?: number | null | undefined;
    stock?: number | undefined; 
    low_stock_threshold?: number | undefined;
    condition?: string | undefined;
    status?: string | undefined; 
    blurb?: string | undefined;
    slug?: string | undefined;
    sku?: string | undefined;
    specs?: Record<string, any> | undefined;
    badge?: string | null | undefined;
  }) => data)
  .handler(async ({ data }) => {
    try {
      const supabase = getAdminClient();
      const { id, ...patch } = data;
      const cleanPatch: Record<string, any> = {};
      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined) {
          cleanPatch[key] = value;
        }
      }
      cleanPatch["updated_at"] = new Date().toISOString();

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      let query = supabase.from("products").update(cleanPatch as any);
      query = isUuid ? query.eq("id", id) : query.eq("sku", id);
      const { error } = await query;
      if (error) {
        console.error("[adminUpdateProduct] Supabase error:", error.message);
        throw new Error(error.message);
      }
    } catch (err: any) {
      console.error("[adminUpdateProduct] Catch error:", err.message);
      throw err;
    }
    return { ok: true };
  });

// ─── Orders ───────────────────────────────────────────────────────────────────

export const adminListOrders = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const supabase = getAdminClient() as any;
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id, status, total, shipping_address, notes, created_at, updated_at",
      )
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw new Error(error.message);
    if (!data || data.length === 0) {
      return [];
    }
    return data;
  } catch (err: any) {
    throw err;
  }
});

export const adminUpdateOrderStatus = createServerFn({ method: "POST" })
  .validator((data: { id: string; status: string }) => data)
  .handler(async ({ data }) => {
    try {
      const supabase = getAdminClient();
      const db = supabase as any;

      const { data: order } = await db
        .from("orders")
        .select("total, referred_by, status, shipping_address")
        .eq("id", data.id)
        .single();

      // If marking as delivered, process referral reward
      if (data.status === "delivered" && order && order.status !== "delivered" && order.referred_by) {
        const rewardAmount = Math.floor((order.total || 0) * 0.05);
        if (rewardAmount > 0) {
          const { data: referrer } = await db
            .from("profiles")
            .select("store_credit")
            .eq("id", order.referred_by)
            .single();

          if (referrer) {
            await db
              .from("profiles")
              .update({ store_credit: (referrer.store_credit || 0) + rewardAmount })
              .eq("id", order.referred_by);
          }
        }
      }

      const now = new Date().toISOString();
      const addr =
        order?.shipping_address && typeof order.shipping_address === "object"
          ? { ...order.shipping_address }
          : {};

      if (data.status === "processing" && !addr.acceptedAt) {
        addr.acceptedAt = now;
      }
      if (data.status === "delivered" && !addr.deliveredAt) {
        addr.deliveredAt = now;
      }

      const { error } = await db
        .from("orders")
        .update({
          status: data.status,
          shipping_address: addr,
          updated_at: now,
        })
        .eq("id", data.id);
      if (error) throw new Error(error.message);

      // Notify customer via email when accepted or delivered
      if (
        (data.status === "processing" || data.status === "delivered") &&
        order?.status !== data.status &&
        addr?.email
      ) {
        void sendOrderStatusEmail({
          orderNumber: addr.orderNumber || `#${String(data.id).slice(0, 8).toUpperCase()}`,
          customerName: addr.customerName || "Customer",
          email: addr.email,
          status: data.status === "processing" ? "accepted" : "delivered",
          deliveryMethod: addr.deliveryMethod,
        }).catch(() => {});
      }
    } catch (err: any) {
      throw err;
    }
    return { ok: true };
  });

// ─── Dashboard Stats ──────────────────────────────────────────────────────────

export const adminGetStats = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = getAdminClient() as any;
  const [productsRes, ordersRes, profilesRes, sourcingRes] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, sku, slug, name, brand, category, price, compare_at, rating, reviews_count, stock, low_stock_threshold, condition, status, badge, views, blurb, specs, created_at",
      ),
    supabase.from("orders").select("id, status, total, shipping_address, created_at").order("created_at", { ascending: false }),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("sourcing_requests").select("id", { count: "exact", head: true }),
  ]);

  if (productsRes.error) throw new Error(productsRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);

  const products = ((productsRes.data as unknown as ProductRow[]) ?? []).map(mapProduct);
  const orders: any[] = ordersRes.data ?? [];

  const publishedProducts = products.filter((p) => p.status === "Published");
  const draftProducts = products.filter((p) => p.status === "Draft");
  const lowStock = products.filter(
    (p) => p.stock != null && p.stock > 0 && p.stock <= (p.lowStockThreshold ?? 5),
  );

  // Only verified (paid) or admin-accepted orders appear on the main dashboard
  const verifiedOrders = orders.filter((o) => {
    if (o.status === "cancelled") return false;
    const addr = o.shipping_address as Record<string, any> | null;
    const isAccepted = ["processing", "shipped", "delivered"].includes(o.status ?? "");
    const isVerifiedPayment =
      addr?.["paymentStatus"] === "paid" || Boolean(addr?.["paymentReference"]);
    return isAccepted || isVerifiedPayment;
  });

  const totalRevenue = verifiedOrders.reduce((sum, o) => sum + (o.total ?? 0), 0);

  const pendingOrders = orders.filter((o) => o.status === "pending");

  // Real Category Breakdown for inventory
  const categoryCounts: Record<string, number> = {};
  products.forEach((p) => {
    if (p.category) {
      categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1;
    }
  });

  const categoryDistribution = Object.entries(categoryCounts).map(([name, count]) => ({
    name,
    count,
  }));

  return {
    totalProducts: products.length,
    publishedProducts: publishedProducts.length,
    draftProducts: draftProducts.length,
    lowStockItems: lowStock.slice(0, 8),
    lowStockCount: lowStock.length,
    totalOrders: verifiedOrders.length,
    pendingOrdersCount: pendingOrders.length,
    totalRevenue,
    totalCustomers: profilesRes.count ?? 0,
    totalSourcing: sourcingRes.count ?? 0,
    categoryDistribution,
    recentOrders: verifiedOrders.slice(0, 6),
  };
});

// ─── Customers (Profiles + Orders + Auth Emails) ──────────────────────────────

export const adminListCustomers = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const supabase = getAdminClient() as any;

    const [profilesRes, ordersRes, usersRes] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, avatar_url, phone, updated_at")
        .order("updated_at", { ascending: false })
        .limit(200),
      supabase
        .from("orders")
        .select("id, user_id, status, total, shipping_address, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase.auth.admin.listUsers({ perPage: 200 }).catch(() => ({ data: { users: [] } })),
    ]);

    if (profilesRes.error) throw new Error(profilesRes.error.message);

    const authUsers: any[] = usersRes?.data?.users ?? [];
    const authMap = new Map<string, any>();
    for (const u of authUsers) {
      authMap.set(u.id, u);
    }

    const ordersByUser = new Map<string, any[]>();
    for (const o of ordersRes.data ?? []) {
      if (!o.user_id) continue;
      const list = ordersByUser.get(o.user_id) ?? [];
      list.push(o);
      ordersByUser.set(o.user_id, list);
    }

    const profiles: any[] = profilesRes.data ?? [];
    const seenIds = new Set<string>();

    const buildRecord = (id: string, profile?: any) => {
      const auth = authMap.get(id);
      const userOrders = ordersByUser.get(id) ?? [];
      const validOrders = userOrders.filter((o) => o.status !== "cancelled");
      const latestOrder = userOrders[0];
      const latestAddr = latestOrder?.shipping_address as Record<string, any> | null;

      const email: string | null =
        auth?.email || latestAddr?.["email"] || null;
      const fullName: string =
        profile?.full_name ||
        auth?.user_metadata?.["full_name"] ||
        latestAddr?.["customerName"] ||
        (email ? email.split("@")[0] : "Customer");
      const phone: string | null =
        profile?.phone ||
        auth?.user_metadata?.["phone"] ||
        latestAddr?.["phone"] ||
        null;
      const city: string | null = latestAddr?.["city"] || null;
      const totalSpend = validOrders.reduce((sum, o) => sum + Number(o.total ?? 0), 0);

      return {
        id,
        full_name: fullName,
        email,
        phone,
        city,
        avatar_url: profile?.avatar_url || auth?.user_metadata?.["avatar_url"] || null,
        updated_at: profile?.updated_at || auth?.created_at || latestOrder?.created_at || new Date().toISOString(),
        joined_at: auth?.created_at || profile?.updated_at || new Date().toISOString(),
        ordersCount: validOrders.length,
        totalSpend,
        lastOrderAt: latestOrder?.created_at ?? null,
        recentOrders: userOrders.slice(0, 6).map((o) => {
          const a = o.shipping_address as Record<string, any> | null;
          return {
            id: o.id,
            orderNumber: a?.["orderNumber"] || `#${String(o.id).slice(0, 8).toUpperCase()}`,
            status: o.status,
            customerReceived: Boolean(a?.["customerReceived"]),
            total: Number(o.total ?? 0),
            deliveryMethod: a?.["deliveryMethod"] || "delivery",
            createdAt: o.created_at,
          };
        }),
      };
    };

    const customers: ReturnType<typeof buildRecord>[] = [];
    for (const p of profiles) {
      seenIds.add(p.id);
      customers.push(buildRecord(p.id, p));
    }
    // Include any auth users who placed orders or signed up without a profiles row
    for (const u of authUsers) {
      if (!seenIds.has(u.id)) {
        seenIds.add(u.id);
        customers.push(buildRecord(u.id));
      }
    }

    customers.sort((a, b) => {
      if (b.totalSpend !== a.totalSpend) return b.totalSpend - a.totalSpend;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });

    return customers;
  } catch (err: any) {
    throw err;
  }
});

// ─── Create Product ───────────────────────────────────────────────────────────

export const adminCreateProduct = createServerFn({ method: "POST" })
  .validator(
    (data: {
      name: string;
      brand: string;
      category: string;
      price: number;
      compare_at?: number | undefined;
      stock: number;
      low_stock_threshold: number;
      condition: string;
      status: string;
      blurb: string;
      slug: string;
      sku: string;
      specs: Record<string, any>;
      badge?: string | undefined;
    }) => data,
  )
  .handler(async ({ data }) => {
    const supabase = getAdminClient();
    const sku = data.sku?.trim() || `PRD-${Math.floor(1000 + Math.random() * 9000)}`;
    const slug = data.slug?.trim() || data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const insertPayload: any = {
      ...data,
      sku,
      slug,
      badge: data.badge ?? null,
      compare_at: data.compare_at ?? null,
      rating: 0,
      reviews_count: 0,
      views: 0,
    };

    const { error, data: created } = await supabase
      .from("products")
      .insert(insertPayload)
      .select("id, slug")
      .single();
    if (error) throw new Error(error.message);
    return created;
  });

// ─── Analytics ───────────────────────────────────────────────────────────────

export const adminGetAnalytics = createServerFn({ method: "GET" }).handler(async () => {
  let products: any[] = [];
  let orders: any[] = [];
  try {
    const supabase = getAdminClient() as any;
    const [productsRes, ordersRes] = await Promise.all([
      supabase.from("products").select("id, slug, name, brand, category, price, views, status"),
      supabase.from("orders").select("id, status, total, created_at"),
    ]);

    products = (productsRes.data as unknown as ProductRow[] ?? []).map(mapProduct);
    orders = ordersRes.data ?? [];
  } catch (err: any) {
    throw err;
  }

  const totalRevenue = orders
    .filter((o) => o.status !== "cancelled")
    .reduce((sum, o) => sum + (o.total ?? 0), 0);

  const conversionRate = "3.8%";
  const sessions = 8000 + products.reduce((sum, p) => sum + (p.views ?? 0), 0) / 10;
  const avgOrderValue = orders.length > 0 ? totalRevenue / orders.length : 0;

  return {
    totalRevenue,
    conversionRate,
    sessions: Math.round(sessions),
    avgOrderValue,
    products: products.sort((a, b) => (b.views ?? 0) - (a.views ?? 0)),
  };
});

// ─── Product Image Upload ──────────────────────────────────────────────────────

export const adminUploadProductImage = createServerFn({ method: "POST" })
  .validator((data: { base64: string; fileName: string; contentType: string }) => data)
  .handler(async ({ data }) => {
    try {
      const supabase = getAdminClient();
      const buffer = Buffer.from(data.base64, "base64");
      const ext = data.fileName.split(".").pop() || "jpg";
      const cleanName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${ext}`;
      const path = `uploads/${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(path, buffer, {
          contentType: data.contentType,
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("product-images")
        .getPublicUrl(path);

      return { publicUrl: urlData.publicUrl };
    } catch (err: any) {
      console.error("adminUploadProductImage error:", err);
      throw new Error(err.message || "Failed to upload product image");
    }
  });


// ─── Category Image Upload ─────────────────────────────────────────────────────

export const adminUploadCategoryImage = createServerFn({ method: "POST" })
  .validator(
    (data: { base64: string; fileName: string; contentType: string; categoryId: string }) =>
      data,
  )
  .handler(async ({ data }) => {
    try {
      const supabase = getAdminClient();
      const buffer = Buffer.from(data.base64, "base64");
      const ext = data.fileName.split(".").pop() || "webp";
      const cleanName = `category_${data.categoryId}_${Date.now()}.${ext}`;
      const path = `categories/${cleanName}`;

      const { error: uploadError } = await supabase.storage
        .from("product-images")
        .upload(path, buffer, { contentType: data.contentType, upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("product-images")
        .getPublicUrl(path);

      return { publicUrl: urlData.publicUrl, categoryId: data.categoryId };
    } catch (err: any) {
      console.error("adminUploadCategoryImage error:", err);
      throw new Error(err.message || "Failed to upload category image");
    }
  });


// ─── Profile Avatar Upload ───────────────────────────────────────────────────

export const adminUploadAvatar = createServerFn({ method: "POST" })
  .validator(
    (data: { base64: string; fileName: string; contentType: string; userId: string }) =>
      data,
  )
  .handler(async ({ data }) => {
    try {
      const supabase = getAdminClient();
      const buffer = Buffer.from(data.base64, "base64");
      const ext = data.fileName.split(".").pop() || "png";
      const path = `${data.userId}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, buffer, { contentType: data.contentType, upsert: true });

      if (uploadError) throw uploadError;

      const { data: urlData } = supabase.storage
        .from("avatars")
        .getPublicUrl(path);

      const publicUrl = `${urlData.publicUrl}?t=${Date.now()}`;

      // Update auth user metadata directly on server
      try {
        await supabase.auth.admin.updateUserById(data.userId, {
          user_metadata: { avatar_url: publicUrl },
        });
      } catch (authErr) {
        console.warn("Could not update auth user metadata via admin:", authErr);
      }

      return { publicUrl };
    } catch (err: any) {
      console.error("adminUploadAvatar error:", err);
      throw new Error(err.message || "Failed to upload avatar");
    }
  });
