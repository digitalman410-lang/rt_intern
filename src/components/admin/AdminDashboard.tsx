"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { formatDateTime } from "@/components/registration/ui";
import {
  AdminSection,
  AdminStatusBadge,
  PaymentPill,
  adminButtonPrimary,
  adminButtonSecondary,
  adminCardClass,
  adminInputClass,
  adminLabelClass,
} from "@/components/admin/ui";
import {
  ADMIN_PAGE_SIZES,
  ADMIN_PAYMENT_OPTIONS,
  ADMIN_SORT_OPTIONS,
  EMPTY_ADMIN_QUERY,
  adminQueryToSearchParams,
  hasActiveFilters,
  type AdminQueryState,
} from "@/components/admin/query";
import type {
  AdminRegistrationListItem,
  AdminRegistrationListResponse,
  AdminStats,
  ApiErrorBody,
} from "@/lib/api-types";
import {
  DEPARTMENTS,
  STATUS_LABELS,
  SUBMITTED_STATUSES,
  getDepartment,
} from "@/lib/constants";
import { formatPhoneForDisplay } from "@/lib/phone";
import { ADMIN_DATA_CHANGED_EVENT } from "@/lib/site-notifications";
import { cn } from "@/lib/utils";

interface AdminDashboardProps {
  query: AdminQueryState;
  onQueryChange: (patch: Partial<AdminQueryState>) => void;
  onSelectReg: (regNumber: string) => void;
  onUnauthorized: () => void;
}

function deptLabel(id: string | undefined | null): string {
  if (!id) return "";
  return getDepartment(id)?.name ?? id;
}

function PaymentBadges({ item }: { item: AdminRegistrationListItem }) {
  const pills: React.ReactNode[] = [];
  if (item.paymentVerified) {
    pills.push(
      <PaymentPill key="verified" tone="success">
        Payment verified
      </PaymentPill>,
    );
  } else if (item.status === "PAYMENT_SUBMITTED") {
    pills.push(
      <PaymentPill key="awaiting" tone="info">
        Awaiting verification
      </PaymentPill>,
    );
  } else if (item.proofRejected) {
    pills.push(
      <PaymentPill key="rejected" tone="danger">
        Proof rejected
      </PaymentPill>,
    );
  } else if (item.proofSubmitted) {
    pills.push(
      <PaymentPill key="proof" tone="neutral">
        Proof on file
      </PaymentPill>,
    );
  } else {
    pills.push(
      <PaymentPill key="pending" tone="warning">
        Payment pending
      </PaymentPill>,
    );
  }

  if (item.paymentChoice === "PAY_LATER" && !item.proofSubmitted) {
    pills.push(
      <PaymentPill key="later" tone="neutral">
        Pay later
      </PaymentPill>,
    );
  }

  return <div className="flex flex-wrap gap-1.5">{pills}</div>;
}

interface StatTile {
  label: string;
  value: number | undefined;
}

/**
 * Admin dashboard: overview counts, searchable/filterable/paginated table of
 * all registrations (cards on mobile, table on desktop) and Excel/CSV export.
 */
export function AdminDashboard({
  query,
  onQueryChange,
  onSelectReg,
  onUnauthorized,
}: AdminDashboardProps) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [list, setList] = useState<AdminRegistrationListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState(query.q);
  const seqRef = useRef(0);

  const params = useMemo(() => adminQueryToSearchParams(query), [query]);

  const load = useCallback(async (): Promise<void> => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [listRes, statsRes] = await Promise.all([
        fetch(`/api/admin/registrations?${params}`, {
          credentials: "same-origin",
          cache: "no-store",
        }),
        fetch("/api/admin/stats", { credentials: "same-origin", cache: "no-store" }),
      ]);
      if (seq !== seqRef.current) return;
      if (listRes.status === 401 || statsRes.status === 401) {
        onUnauthorized();
        return;
      }

      const listJson = (await listRes.json().catch(() => null)) as
        | AdminRegistrationListResponse
        | ApiErrorBody
        | null;
      const statsJson = (await statsRes.json().catch(() => null)) as
        | { ok: true; stats: AdminStats }
        | ApiErrorBody
        | null;
      if (seq !== seqRef.current) return;

      if (!listRes.ok || !listJson || !listJson.ok) {
        const body = listJson && listJson.ok === false ? listJson : null;
        setError(
          body?.message ??
            "Could not load registrations. Check the server connection and try again.",
        );
      } else {
        setList(listJson);
      }

      if (statsRes.ok && statsJson && statsJson.ok) {
        setStats(statsJson.stats);
      }
    } catch {
      if (seq === seqRef.current) {
        setError("Network error. Check your connection and try again.");
      }
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [params, onUnauthorized]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      await Promise.resolve();
      if (!cancelled) await load();
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    const handleDataChanged = () => {
      void load();
    };
    window.addEventListener(ADMIN_DATA_CHANGED_EVENT, handleDataChanged);
    return () => window.removeEventListener(ADMIN_DATA_CHANGED_EVENT, handleDataChanged);
  }, [load]);

  function updateFilter<K extends keyof AdminQueryState>(
    key: K,
    value: AdminQueryState[K],
  ): void {
    onQueryChange({ [key]: value, page: 1 } as Partial<AdminQueryState>);
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onQueryChange({ q: searchText.trim(), page: 1 });
  }

  function handleReset(): void {
    setSearchText("");
    onQueryChange({ ...EMPTY_ADMIN_QUERY });
  }

  const exportHref = (format: "csv" | "xlsx"): string => {
    const search = adminQueryToSearchParams(query, { includePage: false, format });
    return `/api/admin/export?${search}`;
  };

  const tiles: StatTile[] = [
    { label: "Total registrations", value: stats?.total },
    { label: "Awaiting payment", value: stats?.byStatus.AWAITING_PAYMENT },
    { label: "Payment submitted", value: stats?.byStatus.PAYMENT_SUBMITTED },
    { label: "Approved", value: stats?.byStatus.APPROVED },
    { label: "Rejected", value: stats?.byStatus.REJECTED },
    { label: "Payments verified", value: stats?.paymentVerified },
  ];

  const total = list?.total ?? 0;
  const page = list?.page ?? query.page;
  const totalPages = list?.totalPages ?? 1;
  const pageSize = list?.pageSize ?? query.pageSize;
  const startIndex = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(total, startIndex - 1 + pageSize);
  const filtersActive = hasActiveFilters(query);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-primary">
            HSW-2027 · Admin
          </p>
          <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight text-ink">
            Registrations
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            void load();
          }}
          disabled={loading}
          className={adminButtonSecondary}
        >
          {loading && list ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <section aria-label="Registration overview" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl border border-line bg-surface p-3 shadow-card sm:p-4">
            <p className="text-xs font-medium leading-snug text-muted">{tile.label}</p>
            <p className="mt-1 text-2xl font-bold leading-none tracking-tight text-ink">
              {stats ? tile.value ?? 0 : "–"}
            </p>
          </div>
        ))}
      </section>

      <form
        onSubmit={handleSearchSubmit}
        role="search"
        aria-label="Filter registrations"
        className={adminCardClass}
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="sm:col-span-2 lg:col-span-4">
            <label htmlFor="admin-search" className={adminLabelClass}>
              Search
            </label>
            <input
              id="admin-search"
              type="search"
              value={searchText}
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Name, reg no, phone, txn…"
              className={cn(adminInputClass, "mt-1.5")}
              maxLength={100}
              enterKeyHint="search"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="admin-filter-status" className={adminLabelClass}>
              Status
            </label>
            <select
              id="admin-filter-status"
              value={query.status}
              onChange={(event) =>
                updateFilter("status", event.target.value as AdminQueryState["status"])
              }
              className={cn(adminInputClass, "mt-1.5")}
            >
              <option value="">All statuses</option>
              {SUBMITTED_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status].en}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="admin-filter-payment" className={adminLabelClass}>
              Payment
            </label>
            <select
              id="admin-filter-payment"
              value={query.payment}
              onChange={(event) =>
                updateFilter("payment", event.target.value as AdminQueryState["payment"])
              }
              className={cn(adminInputClass, "mt-1.5")}
            >
              <option value="">All payments</option>
              {ADMIN_PAYMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="admin-filter-department" className={adminLabelClass}>
              Department
            </label>
            <select
              id="admin-filter-department"
              value={query.department}
              onChange={(event) =>
                updateFilter(
                  "department",
                  event.target.value as AdminQueryState["department"],
                )
              }
              className={cn(adminInputClass, "mt-1.5")}
            >
              <option value="">All departments</option>
              {DEPARTMENTS.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="admin-sort" className={adminLabelClass}>
              Sort
            </label>
            <select
              id="admin-sort"
              value={query.sort}
              onChange={(event) =>
                updateFilter("sort", event.target.value as AdminQueryState["sort"])
              }
              className={cn(adminInputClass, "mt-1.5")}
            >
              {ADMIN_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="submit" className={adminButtonPrimary}>
            Search
          </button>
          {filtersActive || searchText ? (
            <button type="button" onClick={handleReset} className={adminButtonSecondary}>
              Reset filters
            </button>
          ) : null}
          <span className="ml-auto flex flex-wrap gap-2">
            <a href={exportHref("xlsx")} download className={adminButtonSecondary}>
              Export Excel
            </a>
            <a href={exportHref("csv")} download className={adminButtonSecondary}>
              Export CSV
            </a>
          </span>
        </div>
      </form>

      {error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm leading-relaxed text-danger"
        >
          <span className="font-medium">{error}</span>
          <button
            type="button"
            onClick={() => {
              void load();
            }}
            className={adminButtonSecondary}
          >
            Try again
          </button>
        </div>
      ) : null}

      {!list && loading ? (
        <p role="status" className="text-sm text-muted">
          Loading registrations…
        </p>
      ) : null}

      {list && list.items.length === 0 && !loading ? (
        <AdminSection title="No registrations found">
          <p className="text-sm leading-relaxed text-muted">
            {filtersActive
              ? "No registration matches the current search and filters. Try clearing them."
              : "New registrations will appear here as soon as students submit the form."}
          </p>
          {filtersActive ? (
            <button type="button" onClick={handleReset} className={cn(adminButtonSecondary, "mt-3")}>
              Clear filters
            </button>
          ) : null}
        </AdminSection>
      ) : null}

      {list && list.items.length > 0 ? (
        <>
          <ul className="space-y-3 lg:hidden">
            {list.items.map((item) => (
              <li key={item.regNumber}>
                <article className="rounded-xl border border-line bg-surface p-4 shadow-card">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold tracking-wide text-primary">
                        {item.regNumber}
                      </p>
                      <h2 className="mt-0.5 break-words text-base font-semibold leading-snug text-ink">
                        {item.fullName}
                      </h2>
                    </div>
                    <AdminStatusBadge status={item.status} className="shrink-0" />
                  </div>

                  <div className="mt-2">
                    <PaymentBadges item={item} />
                  </div>

                  <dl className="mt-3 space-y-1.5 text-xs leading-relaxed">
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                      <dt className="text-subtle">Phone</dt>
                      <dd className="font-medium text-ink">{formatPhoneForDisplay(item.phone)}</dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                      <dt className="text-subtle">School</dt>
                      <dd className="text-right font-medium text-ink">
                        {item.schoolName} · {item.level}
                      </dd>
                    </div>
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                      <dt className="text-subtle">Preferred department</dt>
                      <dd className="text-right font-medium text-ink">
                        {deptLabel(item.preferredDepartment)}
                      </dd>
                    </div>
                    {item.departmentAssigned ? (
                      <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                        <dt className="text-subtle">Assigned department</dt>
                        <dd className="text-right font-medium text-ink">
                          {deptLabel(item.departmentAssigned)}
                        </dd>
                      </div>
                    ) : null}
                    {item.transactionId ? (
                      <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                        <dt className="text-subtle">Transaction ID</dt>
                        <dd className="break-all text-right font-medium text-ink">
                          {item.transactionId}
                        </dd>
                      </div>
                    ) : null}
                    <div className="flex flex-wrap justify-between gap-x-3 gap-y-0.5">
                      <dt className="text-subtle">Submitted</dt>
                      <dd className="font-medium text-ink">{formatDateTime(item.submittedAt)}</dd>
                    </div>
                  </dl>

                  <button
                    type="button"
                    onClick={() => onSelectReg(item.regNumber)}
                    aria-label={`View registration ${item.regNumber}`}
                    className={cn(adminButtonSecondary, "mt-3 w-full")}
                  >
                    View details
                  </button>
                </article>
              </li>
            ))}
          </ul>

          <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface shadow-card lg:block">
            <table className="w-full min-w-[980px] border-collapse text-left text-sm">
              <thead className="border-b border-line bg-canvas/70 text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Registration</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Student</th>
                  <th scope="col" className="px-4 py-3 font-semibold">School</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Departments</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Payment</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {list.items.map((item) => (
                  <tr key={item.regNumber} className="align-top hover:bg-canvas/50">
                    <td className="px-4 py-3">
                      <p className="font-bold tracking-wide text-primary">{item.regNumber}</p>
                      <p className="mt-0.5 text-xs text-muted">{formatDateTime(item.submittedAt)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{item.fullName}</p>
                      <p className="text-xs text-muted">{formatPhoneForDisplay(item.phone)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-ink">{item.schoolName}</p>
                      <p className="text-xs text-muted">
                        {item.level} · {item.option}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-ink">{deptLabel(item.preferredDepartment)}</p>
                      {item.departmentAssigned ? (
                        <p className="text-xs text-muted">
                          Assigned: {deptLabel(item.departmentAssigned)}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <PaymentBadges item={item} />
                      {item.transactionId ? (
                        <p className="mt-1 break-all text-xs text-muted">
                          Txn {item.transactionId}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <AdminStatusBadge status={item.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectReg(item.regNumber)}
                        aria-label={`View registration ${item.regNumber}`}
                        className={cn(adminButtonSecondary, "min-h-11 px-3 py-1.5")}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p role="status" aria-live="polite" className="text-xs leading-relaxed text-muted">
                {loading ? "Updating…" : `Showing ${startIndex}–${endIndex} of ${total} registration${total === 1 ? "" : "s"}`}
              </p>
              <label className="flex items-center gap-2 text-xs text-muted">
                Rows per page
                <select
                  id="admin-page-size"
                  aria-label="Rows per page"
                  value={query.pageSize}
                  onChange={(event) =>
                    onQueryChange({ pageSize: Number(event.target.value), page: 1 })
                  }
                  className={cn(adminInputClass, "min-h-11 w-auto py-1.5 text-sm")}
                >
                  {ADMIN_PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onQueryChange({ page: Math.max(1, page - 1) })}
                disabled={page <= 1 || loading}
                aria-label="Previous page"
                className={adminButtonSecondary}
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-ink">
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => onQueryChange({ page: Math.min(totalPages, page + 1) })}
                disabled={page >= totalPages || loading}
                aria-label="Next page"
                className={adminButtonSecondary}
              >
                Next
              </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
