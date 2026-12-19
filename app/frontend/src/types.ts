// Types mirror the API contract in openspec/changes/microservices-platform/design.md section 4.

export interface Category {
  slug: string;
  name: string;
  tagline: string;
  product_count: number;
}

export interface Need {
  slug: string;
  name: string;
  image_url: string;
  product_count: number;
}

export interface ProductRef {
  slug: string;
  name: string;
}

export interface Product {
  ref: string;
  slug: string;
  name: string;
  category: { slug: string; name: string };
  need: { slug: string; name: string } | null;
  type: string | null;
  format: string;
  presentation: string;
  invima: string | null;
  benefits: string[];
  description: string;
  advisor_tags: string[];
  image_url: string;
  price: number | null;
  /** Supplier line, e.g. Greenlab or Naturpro. */
  brand: string | null;
  /** Public price found online for the same product (reference only). */
  market_price: number | null;
  is_viral: boolean;
  is_trending: boolean;
  is_active: boolean;
}

export interface ProductListResponse {
  items: Product[];
  total: number;
  limit: number;
  offset: number;
}

export type AvailabilityStatus = "available" | "low" | "out";

export interface Availability {
  ref: string;
  status: AvailabilityStatus;
}

export interface BusinessProfile {
  name: string;
  tagline: string;
  description: string;
}

export interface BusinessContacts {
  whatsapp: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  hours: string | null;
  instagram: string | null;
  facebook: string | null;
}

export interface BusinessService {
  id: number;
  title: string;
  description: string;
  icon: string;
}

export interface BusinessMedia {
  id: number;
  kind: "hero" | "need" | "gallery";
  title: string;
  url: string;
  alt: string;
}

export interface Business {
  profile: BusinessProfile;
  contacts: BusinessContacts;
  services: BusinessService[];
  media: BusinessMedia[];
}

export type CartSource = "catalog" | "advisor";

export interface CartItem {
  ref: string;
  slug: string;
  name: string;
  image_url: string;
  price: number | null;
  quantity: number;
  line_total: number;
  source: CartSource;
}

export interface Cart {
  token: string;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  has_unpriced: boolean;
}

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "preparing"
  | "shipped"
  | "delivered"
  | "cancelled";

export interface OrderItem {
  ref: string;
  slug: string;
  name: string;
  image_url: string;
  unit_price: number | null;
  quantity: number;
  line_total: number;
  source: CartSource;
}

export interface OrderHistoryEntry {
  from_status: OrderStatus | null;
  to_status: OrderStatus;
  at: string;
}

export interface Order {
  id: number;
  code: string;
  /** The order code plus a random part: whoever has it can follow the order. */
  tracking_code: string;
  status: OrderStatus;
  customer_name: string;
  customer_phone: string;
  customer_city: string;
  /** Null on orders placed before the address was required. */
  customer_address: string | null;
  customer_neighborhood: string | null;
  notes: string | null;
  items: OrderItem[];
  subtotal: number | null;
  discount: number;
  coupon_code: string | null;
  /** Null with zone "por_confirmar" when the city is unknown; both null on orders older than delivery rates. */
  shipping_cost: number | null;
  shipping_zone: ShippingZone | null;
  distance_km: number | null;
  weight_g: number | null;
  /** Where to deliver, when the customer shared it. */
  latitude: number | null;
  longitude: number | null;
  total: number;
  has_unpriced: boolean;
  created_at: string;
  updated_at: string;
  history: OrderHistoryEntry[];
}

/** The public view of an order: no personal data. */
export type TrackedOrder = Pick<
  Order,
  "code" | "tracking_code" | "status" | "items" | "subtotal" | "discount" | "shipping_cost" | "shipping_zone" | "total" | "has_unpriced" | "created_at" | "updated_at" | "history"
>;

export type ShippingZone = "pasto" | "nacional" | "por_confirmar";

export interface ShippingQuote {
  city: string | null;
  zone: ShippingZone;
  distance_km: number | null;
  weight_g: number;
  /** Null when the city is not recognized: the business confirms it. */
  cost: number | null;
  exact_location: boolean;
}

export interface CouponPreview {
  percent: number;
  discount: number;
  total: number;
}

export interface CustomerAccount {
  name: string;
  email: string;
  phone: string;
  coupon: {
    code: string;
    percent: number;
    /** not_first: the customer already bought something; the coupon is for the first purchase. */
    status: "active" | "used" | "expired" | "not_first";
    expires_on: string;
    email_sent: boolean;
  };
}

export interface CheckoutResponse {
  order: Order;
  whatsapp_url: string | null;
}

export interface AdvisorRecommendation {
  ref: string;
  slug: string;
  name: string;
  /** Null when the product was only mentioned in the reply, not explicitly recommended. */
  reason: string | null;
  image_url: string;
  price: number | null;
  /** Missing on conversations saved before availability existed. */
  availability?: AvailabilityStatus;
}

export interface AdvisorChatResponse {
  reply: string;
  recommendations: AdvisorRecommendation[];
  model: string;
}

export interface AdvisorMessage {
  role: "user" | "assistant";
  content: string;
}

export interface HealthResponse {
  status: string;
  services: Record<string, { status: string; latency_ms: number }>;
}

// --- Admin types ---

export interface DashboardMetrics {
  range_days: number;
  orders_total: number;
  orders_in_range: number;
  by_status: Record<OrderStatus, number>;
  revenue: number;
  avg_order_value: number;
  units_sold: number;
  cancellation_rate: number;
  advisor_share: number;
  daily: { date: string; orders: number; revenue: number }[];
  top_products: { ref: string; name: string; units: number; revenue: number }[];
}

export interface InventorySummary {
  tracked: number;
  untracked: number;
  low: number;
  out: number;
}

export interface AdvisorStats {
  conversations: number;
  recommendations: number;
  top_recommended: { ref: string; name: string; count: number }[];
}

export interface CatalogSummary {
  products: number;
  active: number;
  unpriced: number;
}

export interface AdminDashboard {
  orders: DashboardMetrics | null;
  inventory: InventorySummary | null;
  advisor: AdvisorStats | null;
  catalog: CatalogSummary | null;
  messages: { new: number } | null;
  errors?: Record<string, string>;
}

export interface AdminOrderListItem {
  id: number;
  code: string;
  status: OrderStatus;
  customer_name: string;
  customer_city: string;
  created_at: string;
  items: { quantity: number }[];
  total: number;
}

export interface StockRow {
  ref: string;
  quantity: number | null;
  low_stock_threshold: number;
  status: AvailabilityStatus | "untracked";
  tracked: boolean;
  updated_at: string;
  name?: string;
  image_url?: string;
}

/** Admin view of a product: adds what we pay the supplier and the resulting margin. */
export interface AdminProductRow extends Product {
  /** Where the product comes from: Greenlab, Naturpro, El Oasis, the WhatsApp photo catalog or Salud Inteligente itself (homemade). */
  supplier: string | null;
  cost_price: number | null;
  supplier_store_price: number | null;
  market_source: string | null;
  margin_percent: number | null;
}

export interface AdminProductList {
  items: AdminProductRow[];
  total: number;
}

export interface ContactMessage {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  message: string;
  status: "new" | "read" | "archived";
  created_at: string;
}

export interface OrderNotification {
  id: number;
  order_code: string | null;
  recipient: string;
  status: "sent" | "failed" | "skipped";
  error: string | null;
  created_at: string;
}

export interface NotificationStatus {
  sms_configured: boolean;
  /** Names of the Twilio variables still missing on the server. */
  sms_missing?: string[];
  email_configured?: boolean;
  /** A single string from notifications services older than the multi-number SMS. */
  order_sms_to: string[] | string;
}

export interface AdminUser {
  id: number;
  name: string;
  email: string;
}

export interface VisitAnalytics {
  days: number;
  visits: number;
  pageviews: number;
  avg_visit_seconds: number;
  total_seconds: number;
  bounce_rate: number;
  daily: Array<{ date: string; visits: number; pageviews: number }>;
  top_pages: Array<{ path: string; views: number; avg_seconds: number }>;
  landing_pages: Array<{ path: string; visits: number }>;
  devices: { mobile: number; desktop: number };
  referrers: Array<{ host: string; visits: number }>;
  events: Array<{ name: string; label: string | null; count: number }>;
  contact_messages: number;
  /** Orders placed in the period; null when the orders service did not answer. */
  orders: number | null;
  order_rate: number | null;
  errors: string[];
}
