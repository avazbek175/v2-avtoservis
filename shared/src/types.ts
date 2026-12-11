/**
 * API contract shared between server and client.
 * These are *type only* definitions; runtime validation lives on the server (zod).
 */

export type Currency = "UZS" | "USD";
export type Role = "super_admin" | "master";

/** Module-level permission scopes grantable to a `master`. Super admin always passes. */
export const PERMISSIONS = [
  "worklogs",
  "debts",
  "settings",
  "media",
  "services",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export interface UserDTO {
  id: number;
  fullName: string;
  username: string;
  email: string | null;
  role: Role;
  permissions: Permission[];
  isActive: boolean;
  createdAt: string;
}

export interface MeDTO extends UserDTO {
  /** convenience flag for UI */
  isSuperAdmin: boolean;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface ApiErrorBody {
  error: string;
  code?: string;
  details?: unknown;
}

/* ------------------------------------------------------------------ services */

export interface ServiceDTO {
  id: number;
  name: string;
  description: string;
  benefits: string[];
  image: string | null;
  icon: string | null;
  /** legacy free-text price kept for compatibility */
  price: string | null;
  priceAmount: number | null;
  priceCurrency: Currency | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
}

/* ------------------------------------------------------------------ settings */

export interface SiteSettings {
  name: string;
  tagline: string;
  description: string;
  logo: string | null;
  favicon: string | null;
  phone: string;
  address: string;
}

export interface HeroSettings {
  title: string;
  subtitle: string;
  ctaText: string;
  ctaLink: string;
  image: string | null;
}

export interface AboutSettings {
  title: string;
  text: string;
  image: string | null;
  features: string[];
}

export interface ContactSettings {
  phone: string;
  address: string;
  email: string;
  workHours: string;
  mapEmbed: string;
  telegram: string;
  instagram: string;
}

export interface DesignSettings {
  primaryColor: string;
  secondaryColor: string;
  fontSans: string;
  radius: string;
}

export interface FooterSettings {
  text: string;
  copyright: string;
  links: { label: string; href: string }[];
}

export interface WorklogSettings {
  /** when true the public gallery is enabled */
  public_show: boolean;
}

export interface SettingsMap {
  site: SiteSettings;
  hero: HeroSettings;
  about: AboutSettings;
  contact: ContactSettings;
  design: DesignSettings;
  footer: FooterSettings;
  worklog: WorklogSettings;
}

export type SettingKey = keyof SettingsMap;

/** Public settings intentionally omit the private worklog settings. */
export type PublicSettings = Omit<SettingsMap, "worklog"> & {
  worklog: { public_show: boolean };
};

export type FullSettings = SettingsMap;

/* ------------------------------------------------------------------ worklogs */

export type WorklogStatus = "Jarayonda" | "Tugallangan";

export interface WorklogImageDTO {
  id: number;
  workLogId: number;
  url: string;
  originalFilename: string;
  createdAt: string;
}

export interface WorklogMaterialDTO {
  id: number;
  productId: number | null;
  productName: string;
  productType: string;
  productUnit: string;
  quantity: number;
}

export interface WorklogDTO {
  id: number;
  masterId: number;
  masterName: string | null;
  title: string;
  customerName: string;
  customerPhone: string;
  carMake: string;
  carModel: string;
  carPlate: string;
  carYear: string | null;
  serviceType: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  price: number;
  currency: Currency;
  status: WorklogStatus;
  isPublic: boolean;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface WorklogDetailDTO extends WorklogDTO {
  images: WorklogImageDTO[];
  materials: WorklogMaterialDTO[];
}

export interface WorklogStats {
  UZS: { earnings: number; count: number };
  USD: { earnings: number; count: number };
}

export interface PublicWorklogDTO {
  id: number;
  title: string;
  carMake: string;
  carModel: string;
  serviceType: string;
  description: string;
  startDate: string | null;
  endDate: string | null;
  masterName: string | null;
  images: string[];
}

/* --------------------------------------------------------------------- debts */

export type DebtStatus = "unpaid" | "partially_paid" | "paid";

export interface DebtDTO {
  id: number;
  customerName: string;
  phone: string;
  service: string;
  description: string;
  debtAmount: number;
  paidAmount: number;
  remainingAmount: number;
  currency: Currency;
  status: DebtStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface DebtPaymentDTO {
  id: number;
  debtId: number;
  amount: number;
  currency: Currency;
  note: string;
  createdBy: number | null;
  createdByUsername: string | null;
  createdAt: string;
}

export interface AuditEntryDTO {
  id: number;
  action: string;
  adminId: number | null;
  adminUsername: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface DebtDetailDTO extends DebtDTO {
  payments: DebtPaymentDTO[];
  audit: AuditEntryDTO[];
}

export interface CurrencyTotals {
  UZS: { total: number; paid: number; remaining: number; count: number };
  USD: { total: number; paid: number; remaining: number; count: number };
}

/* ------------------------------------------------------------------ expenses */

export type ExpenseStatus = "unpaid" | "partially_paid" | "paid";

export interface ExpenseDTO {
  id: number;
  title: string;
  category: string;
  supplier: string;
  masterId: number | null;
  masterName: string | null;
  description: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  currency: Currency;
  status: ExpenseStatus;
  expenseDate: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface ExpensePaymentDTO {
  id: number;
  expenseId: number;
  amount: number;
  currency: Currency;
  note: string;
  createdBy: number | null;
  createdByUsername: string | null;
  createdAt: string;
  voidedAt: string | null;
  voidedBy: number | null;
  voidReason: string | null;
}

export interface ExpenseDetailDTO extends ExpenseDTO {
  payments: ExpensePaymentDTO[];
  audit: AuditEntryDTO[];
}

/* ----------------------------------------------------------------- inventory */

export type ProductType = "oil" | "filter" | "part";
export type ProductUnit = "liter" | "piece" | "set" | "pair" | "other";
export type MovementType = "purchase" | "consumption" | "adjustment";

export interface InventoryProductDTO {
  id: number;
  name: string;
  type: ProductType;
  brand: string;
  viscosity: string | null;
  unit: ProductUnit;
  packageSize: string;
  currentQuantity: number;
  minimumQuantity: number;
  costPrice: number;
  markupAmount: number;
  salePrice: number;
  currency: Currency;
  articul: string | null;
  compatibleCar: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface InventoryMovementDTO {
  id: number;
  productId: number | null;
  productName: string;
  productType: string;
  productUnit: string;
  movementType: MovementType;
  quantity: number;
  beforeQuantity: number;
  afterQuantity: number;
  referenceType: string | null;
  referenceId: number | null;
  adminId: number | null;
  adminUsername: string | null;
  note: string;
  createdAt: string;
}

export interface InventoryStats {
  products: number;
  activeProducts: number;
  lowStock: number;
  valueByCurrency: { UZS: number; USD: number };
}

/* ---------------------------------------------------------------- applications */

export type ApplicationStatus = "pending" | "approved" | "rejected";

export interface ApplicationDTO {
  id: number;
  fullName: string;
  phone: string;
  email: string | null;
  username: string;
  specialty: string;
  message: string;
  status: ApplicationStatus;
  rejectionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: number | null;
}

/* ---------------------------------------------------------------------- media */

export interface MediaDTO {
  id: number;
  filename: string;
  originalName: string;
  mime: string;
  size: number;
  url: string;
  createdAt: string;
}

/* ------------------------------------------------------------------ dashboard */

export interface DashboardDTO {
  users: number;
  services: number;
  worklogs: number;
  pendingApplications: number;
  debt: CurrencyTotals;
  expense: {
    UZS: { total: number; paid: number; remaining: number; count: number };
    USD: { total: number; paid: number; remaining: number; count: number };
  };
  inventory: InventoryStats;
  recentWorklogs: WorklogDTO[];
}

/* --------------------------------------------------------------------- auth */

export interface LoginResponse {
  user: MeDTO;
  token: string;
  expiresAt: number;
}
