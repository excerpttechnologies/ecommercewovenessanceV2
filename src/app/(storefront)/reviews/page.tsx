"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { api } from "@/hooks/api";

type Review = {
  id: string;
  sku: string;
  customerName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
  isVerifiedPurchase: boolean;
};

type ReviewData = {
  items: Review[];
  count: number;
  avg: number;
};

type ReviewMeta = {
  total: number;
  page: number;
  pages: number;
};

export default function PublicReviewsPage() {
  const [rating, setRating] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);

  const params = new URLSearchParams({
    page: String(page),
    limit: "12",
    sort,
    ...(rating !== "all" ? { rating } : {}),
  });

  const reviews = useQuery({
    queryKey: ["public-reviews", rating, sort, page],
    queryFn: () =>
      api<ReviewData>(`/api/v1/reviews?${params.toString()}`),
  });

  const data = reviews.data?.data;
  const meta = reviews.data?.meta as ReviewMeta | undefined;

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8">
        <p className="text-xs uppercase tracking-[0.2em] text-muted">
          Customer feedback
        </p>
        <h1 className="mt-2 text-3xl font-semibold">Customer Reviews</h1>
        <p className="mt-2 text-sm text-muted">
          Read experiences and feedback shared by our customers.
        </p>
      </div>

      <div className="mb-6 grid gap-4 rounded-sm border border-line p-5 sm:grid-cols-3">
        <div>
          <p className="text-xs text-muted">Average rating</p>
          <p className="mt-1 text-2xl font-semibold">
            {data?.avg ? data.avg.toFixed(1) : "—"} / 5
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Approved reviews</p>
          <p className="mt-1 text-2xl font-semibold">
            {(data?.count ?? 0).toLocaleString("en-IN")}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted">Customer feedback</p>
          <p className="mt-1 text-sm">Genuine submitted reviews, moderated before publication.</p>
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-3">
        <select
          value={rating}
          onChange={(e) => {
            setRating(e.target.value);
            setPage(1);
          }}
          className="rounded-sm border border-line bg-white px-3 py-2 text-sm"
          aria-label="Filter by rating"
        >
          <option value="all">All ratings</option>
          <option value="5">5 stars</option>
          <option value="4">4 stars</option>
          <option value="3">3 stars</option>
          <option value="2">2 stars</option>
          <option value="1">1 star</option>
        </select>

        <select
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="rounded-sm border border-line bg-white px-3 py-2 text-sm"
          aria-label="Sort reviews"
        >
          <option value="newest">Newest first</option>
          <option value="highest">Highest rating</option>
          <option value="lowest">Lowest rating</option>
        </select>
      </div>

      {reviews.isLoading ? (
        <p className="py-12 text-center text-sm text-muted">Loading reviews...</p>
      ) : reviews.isError ? (
        <p role="alert" className="py-12 text-center text-sm text-red-700">
          Could not load reviews. Please try again.
        </p>
      ) : !data?.items.length ? (
        <div className="rounded-sm border border-line p-10 text-center">
          <p className="font-medium">No reviews found.</p>
          <p className="mt-2 text-sm text-muted">
            There are no approved reviews matching this filter yet.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.items.map((review) => (
            <article key={review.id} className="rounded-sm border border-line p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{review.customerName}</p>
                  <p className="mt-1 text-xs text-muted">
                    {new Date(review.createdAt).toLocaleDateString("en-IN")}
                  </p>
                </div>
                <p className="whitespace-nowrap text-amber-600">
                  {"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}
                </p>
              </div>

              {review.isVerifiedPurchase && (
                <p className="mt-3 text-xs font-medium text-green-700">
                  ✓ Verified purchase
                </p>
              )}

              {review.title && (
                <h2 className="mt-3 font-medium">{review.title}</h2>
              )}

              <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-muted">
                {review.body}
              </p>

              <p className="mt-4 text-xs text-muted">
                Product SKU: {review.sku}
              </p>
            </article>
          ))}
        </div>
      )}

      <div className="mt-8 flex items-center justify-between gap-3">
        <p className="text-xs text-muted">
          Page {page} of {meta?.pages ?? 1}
        </p>
        <div className="flex gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-sm border border-line px-4 py-2 text-sm disabled:opacity-40"
          >
            Previous
          </button>
          <button
            disabled={page >= (meta?.pages ?? 1)}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-sm border border-line px-4 py-2 text-sm disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>

      <div className="mt-10 text-center">
        <Link href="/products" className="text-sm underline underline-offset-4">
          Continue shopping
        </Link>
      </div>
    </main>
  );
}
