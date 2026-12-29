import type { DepartmentId, SubmittedStatus } from "@/lib/constants";

/** Client-side admin list query state (mirrors the admin API query params). */

export type AdminPaymentFilter = "verified" | "unverified" | "proof_rejected";
export type AdminSort = "newest" | "oldest" | "name";

export const ADMIN_PAYMENT_OPTIONS: ReadonlyArray<{
  value: AdminPaymentFilter;
  label: string;
}> = [
  { value: "verified", label: "Payment verified" },
  { value: "unverified", label: "Not verified yet" },
  { value: "proof_rejected", label: "Proof rejected" },
];

export const ADMIN_SORT_OPTIONS: ReadonlyArray<{ value: AdminSort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name", label: "Name (A–Z)" },
];

export const ADMIN_PAGE_SIZES = [10, 25, 50] as const;

export interface AdminQueryState {
  q: string;
  status: "" | SubmittedStatus;
  payment: "" | AdminPaymentFilter;
  department: "" | DepartmentId;
  sort: AdminSort;
  page: number;
  pageSize: number;
}

export const EMPTY_ADMIN_QUERY: AdminQueryState = {
  q: "",
  status: "",
  payment: "",
  department: "",
  sort: "newest",
  page: 1,
  pageSize: 10,
};

export function adminQueryToSearchParams(
  query: AdminQueryState,
  options?: { includePage?: boolean; format?: "csv" | "xlsx" },
): string {
  const params = new URLSearchParams();
  const q = query.q.trim();
  if (q) params.set("q", q);
  if (query.status) params.set("status", query.status);
  if (query.payment) params.set("payment", query.payment);
  if (query.department) params.set("department", query.department);
  if (query.sort !== "newest") params.set("sort", query.sort);
  if (options?.includePage !== false) {
    if (query.page > 1) params.set("page", String(query.page));
    if (query.pageSize !== 10) params.set("pageSize", String(query.pageSize));
  }
  if (options?.format) params.set("format", options.format);
  return params.toString();
}

export function hasActiveFilters(query: AdminQueryState): boolean {
  return Boolean(query.q.trim() || query.status || query.payment || query.department);
}
