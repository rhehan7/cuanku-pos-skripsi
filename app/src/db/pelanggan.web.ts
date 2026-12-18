/**
 * Versi web (pratinjau di browser saja) dari pelanggan.ts: data di prefs (localStorage), aturan sama dengan versi HP.
 */
import * as Crypto from 'expo-crypto';

import { getPref, setPref } from '@/db/prefs';
import { customerNameError, normalizePhone, phoneError, standardName, type Customer } from '@/domain/pelanggan';
import { nameKey } from '@/domain/produk-baru';
import type { AddCustomerResult, ArchiveCustomerResult, UpdateCustomerResult } from './pelanggan';
import { listOrders } from './pesanan.web';

export type { AddCustomerResult, ArchiveCustomerResult, UpdateCustomerResult } from './pelanggan';

interface Row extends Customer {
  archivedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const KEY = 'db.customers';

function rows(): Row[] {
  try {
    const raw = getPref(KEY);
    return raw ? (JSON.parse(raw) as Row[]) : [];
  } catch {
    return [];
  }
}

const active = () => rows().filter((row) => !row.archivedAt);
const plain = ({ id, name, phone }: Row): Customer => ({ id, name, phone });

export function listCustomers(): Customer[] {
  return active()
    .sort((a, b) => (nameKey(a.name) < nameKey(b.name) ? -1 : nameKey(a.name) > nameKey(b.name) ? 1 : 0))
    .map(plain);
}

export function getCustomer(id: string): Customer | null {
  const found = active().find((saved) => saved.id === id);
  return found ? plain(found) : null;
}

export function customerNameKeys(exceptId?: string): Set<string> {
  return new Set(active().filter((customer) => customer.id !== exceptId).map((customer) => nameKey(customer.name)));
}

export function updateCustomer(id: string, name: string, phone = ''): UpdateCustomerResult {
  if (!getCustomer(id)) return { ok: false, missing: true };
  const error = customerNameError(name, customerNameKeys(id));
  if (error) return { ok: false, error, field: 'name' };
  const cleanPhone = normalizePhone(phone);
  if (cleanPhone === null) return { ok: false, error: phoneError(phone) ?? '', field: 'phone' };
  const customer: Customer = { id, name: standardName(name), phone: cleanPhone || null };
  const now = new Date().toISOString();
  setPref(KEY, JSON.stringify(rows().map((row) => (row.id === id ? { ...row, ...customer, updatedAt: now } : row))));
  return { ok: true, customer };
}

export function archiveCustomer(id: string): ArchiveCustomerResult {
  const existing = getCustomer(id);
  if (!existing) return { ok: false, missing: true };
  if (listOrders().some((order) => order.customerId === id)) return { ok: false, hasOrder: true };
  const now = new Date().toISOString();
  setPref(KEY, JSON.stringify(rows().map((row) => (row.id === id ? { ...row, archivedAt: now, updatedAt: now } : row))));
  return { ok: true, name: existing.name };
}

export function addCustomer(name: string, phone = ''): AddCustomerResult {
  const error = customerNameError(name, customerNameKeys());
  if (error) return { ok: false, error, field: 'name' };
  const cleanPhone = normalizePhone(phone);
  if (cleanPhone === null) return { ok: false, error: phoneError(phone) ?? '', field: 'phone' };
  const now = new Date().toISOString();
  const row: Row = { id: Crypto.randomUUID(), name: standardName(name), phone: cleanPhone || null, createdAt: now, updatedAt: now };
  setPref(KEY, JSON.stringify([...rows(), row]));
  return { ok: true, customer: plain(row) };
}

