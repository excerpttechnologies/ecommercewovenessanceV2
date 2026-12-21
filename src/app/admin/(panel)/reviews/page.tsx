
"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/hooks/api";
import { askConfirm } from "@/store/confirm";

type ReviewStatus = "pending" | "approved" | "rejected" | "all";

type Review = {
  id: string;
  sku: string;
  customerName: string;
  rating: number;
  title: string;
  body: string;
  status: Exclude<ReviewStatus, "all">;
  isVerifiedPurchase: boolean;
  createdAt: string;
};

type ReviewMeta = {
  total: number;
  page: number;
  limit: number;
  pages: number;
  summary: {
    pending: number;
    approved: number;
    rejected: number;
  };
  source?: string;
};

export default function ReviewsPage() {
  const [status, setStatus] = useState<ReviewStatus>("pending");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const queryClient = useQueryClient();
  const normalizedSearch = search.trim();

  const params = new URLSearchParams({
    status,
    page: String(page),
    limit: "20",
    ...(normalizedSearch ? { q: normalizedSearch } : {}),
  });

  const query = useQuery({
    queryKey: ["admin", "customer-reviews", status, normalizedSearch, page],
    queryFn: () =>
      api<Review[]>(`/api/v1/admin/reviews?${params.toString()}`),
  });

  const meta = query.data?.meta as ReviewMeta | undefined;
  const items = query.data?.data ?? [];
  const summary = meta?.summary;

  const invalidateReviews = () =>
    queryClient.invalidateQueries({
      queryKey: ["admin", "customer-reviews"],
    });

  const updateReview = useMutation({
    mutationFn: ({
      id,
      nextStatus,
    }: {
      id: string;
      nextStatus: Exclude<ReviewStatus, "all">;
    }) =>
      api(`/api/v1/admin/reviews/${id}`, {
        method: "PATCH",
        json: { status: nextStatus },
      }),
    onSuccess: invalidateReviews,
  });

  const deleteReview = useMutation({
    mutationFn: (id: string) =>
      api(`/api/v1/admin/reviews/${id}`, {
        method: "DELETE",
      }),
    onSuccess: invalidateReviews,
  });

  const busy = updateReview.isPending || deleteReview.isPending;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Customer Reviews</h1>
        <p className="mt-1 text-sm text-muted">
          Review and moderate customer-submitted product reviews.
        </p>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: "Pending", value: summary?.pending ?? 0 },
          { label: "Approved", value: summary?.approved ?? 0 },
          { label: "Rejected", value: summary?.rejected ?? 0 },
          { label: "Total Reviews", value: meta?.total ?? 0 },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-sm border border-line bg-white p-4"
          >
            <p className="text-xs text-muted">{item.label}</p>
            <p className="mt-2 text-2xl font-semibold">{item.value}</p>
          </div>
        ))}
      </div>

      {/* Search and filter */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search SKU, customer or review..."
          className="min-w-0 flex-1 rounded-sm border border-line bg-white px-3 py-2 text-sm"
        />

        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ReviewStatus);
            setPage(1);
          }}
          className="rounded-sm border border-line bg-white px-3 py-2 text-sm"
        >
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="all">All reviews</option>
        </select>
      </div>

      {/* Errors */}
      {(query.isError || updateReview.isError || deleteReview.isError) && (
        <p
          role="alert"
          className="rounded-sm border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {query.isError
            ? `Could not load reviews: ${(query.error as Error).message}`
            : updateReview.isError
              ? `Update failed: ${(updateReview.error as Error).message}`
              : `Delete failed: ${(deleteReview.error as Error).message}`}
        </p>
      )}

      {/* Reviews */}
      {query.isLoading ? (
        <p className="py-10 text-center text-sm text-muted">
          Loading customer reviews...
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-sm border border-line p-10 text-center text-sm text-muted">
          No customer reviews found.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((review) => (
            <article
              key={review.id}
              className="rounded-sm border border-line bg-white p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{review.customerName}</p>
                  <p className="mt-1 text-xs text-muted">
                    SKU: {review.sku} ·{" "}
                    {new Date(review.createdAt).toLocaleString("en-IN")}
                  </p>
                </div>

                <div className="text-right">
                  <p className="font-medium text-amber-600">
                    {"★".repeat(Math.max(0, Math.min(5, review.rating)))}
                    {"☆".repeat(
                      5 - Math.max(0, Math.min(5, review.rating))
                    )}
                  </p>
                  <span className="text-xs capitalize text-muted">
                    {review.status}
                  </span>
                </div>
              </div>

              {review.isVerifiedPurchase && (
                <p className="mt-2 text-xs font-medium text-green-700">
                  ✓ Verified purchase
                </p>
              )}

              {review.title && (
                <h3 className="mt-3 font-medium">{review.title}</h3>
              )}

              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">
                {review.body}
              </p>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                {review.status !== "approved" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      updateReview.mutate({
                        id: review.id,
                        nextStatus: "approved",
                      })
                    }
                    className="rounded-sm bg-green-700 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Approve
                  </button>
                )}

                {review.status !== "rejected" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      updateReview.mutate({
                        id: review.id,
                        nextStatus: "rejected",
                      })
                    }
                    className="rounded-sm border border-red-300 px-3 py-2 text-xs font-medium text-red-700 disabled:opacity-50"
                  >
                    Reject
                  </button>
                )}

                {review.status !== "pending" && (
                  <button
                    disabled={busy}
                    onClick={() =>
                      updateReview.mutate({
                        id: review.id,
                        nextStatus: "pending",
                      })
                    }
                    className="rounded-sm border border-line px-3 py-2 text-xs disabled:opacity-50"
                  >
                    Return to pending
                  </button>
                )}

                <button
                  disabled={busy}
                  onClick={async () => {
                    if (await askConfirm({ title: "Delete this review?", message: "It will be removed permanently.", confirmLabel: "Delete", danger: true })) {
                      deleteReview.mutate(review.id);
                    }
                  }}
                  className="ml-auto rounded-sm border border-red-300 px-3 py-2 text-xs text-red-700 disabled:opacity-50"
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between gap-3 text-sm">
        <p className="text-muted">
          Page {page} of {meta?.pages ?? 1}
        </p>

        <div className="flex gap-2">
          <button
            disabled={page <= 1 || query.isFetching}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-sm border border-line px-3 py-2 disabled:opacity-40"
          >
            Previous
          </button>

          <button
            disabled={page >= (meta?.pages ?? 1) || query.isFetching}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-sm border border-line px-3 py-2 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}
