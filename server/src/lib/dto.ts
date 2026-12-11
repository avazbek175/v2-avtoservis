import type { Currency, MeDTO, Permission, Role, ServiceDTO, UserDTO } from "@avtoservis/shared";
import { parseJsonArray } from "./params";

export interface UserRow {
  id: number;
  full_name: string;
  username: string;
  email: string | null;
  role: Role;
  permissions: string;
  is_active: boolean;
  created_at: string;
}

export function toUserDTO(row: UserRow): UserDTO {
  return {
    id: row.id,
    fullName: row.full_name,
    username: row.username,
    email: row.email,
    role: row.role,
    permissions: parseJsonArray(row.permissions) as Permission[],
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export function toMeDTO(row: UserRow): MeDTO {
  return { ...toUserDTO(row), isSuperAdmin: row.role === "super_admin" };
}

export interface ServiceRow {
  id: number;
  name: string;
  description: string | null;
  benefits: string | null;
  image: string | null;
  icon: string | null;
  price: string | null;
  price_amount: number | null;
  price_currency: Currency | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
}

export function toServiceDTO(row: ServiceRow): ServiceDTO {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    benefits: parseJsonArray(row.benefits),
    image: row.image,
    icon: row.icon,
    price: row.price,
    priceAmount: row.price_amount,
    priceCurrency: row.price_currency,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}
