"use client";

import { useQuery } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { api } from "@/hooks/api";
import { TestimonialCarousel, type TestimonialCard } from "./carousels";

type Review = {
  id: string;
  customerName: string;
  rating: number;
  title?: string;
  body: string;
  images?: string[];
  createdAt?: string;
};

export function LatestReviews() {
  const { data, isLoading } = useQuery({
    queryKey: ["homepage-latest-reviews"],
    queryFn: async () => {
  const allReviews: Review[] = [];
  let page = 1;

  while (true) {
    const response = await api<{ items: Review[] }>(
      `/api/v1/reviews?page=${page}&limit=50&sort=newest`
    );

    const reviews = response.data.items ?? [];

    allReviews.push(...reviews);

    if (reviews.length < 50) break;

    page++;
  }

  return allReviews;
},
    staleTime: 60_000,
  });

  const items: TestimonialCard[] = (data ?? []).map((review) => ({
    id: review.id,
    name: review.customerName,
    rating: review.rating,
    text: review.body,
    image: review.images?.[0] ?? null,
  }));

  if (isLoading || !items.length) return null;

  return (
    <div>
      <TestimonialCarousel items={items} />
      <div className="mt-3 flex items-center justify-center gap-1 text-xs text-muted">
        <Star className="h-3.5 w-3.5 fill-gold text-gold" />
        Latest approved customer reviews
      </div>
    </div>
  );
}