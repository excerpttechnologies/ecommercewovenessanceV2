"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star, X  } from "lucide-react";
import { useState, useEffect } from "react";
import { api } from "@/hooks/api";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/input";

interface Review {
  id: string;
  customerName: string;
  rating: number;
  title?: string;
  body: string;
  images?: string[];
  createdAt?: string;
  isVerifiedPurchase?: boolean;
}

interface ReviewResponse {
  items: Review[];
  avg: number;
  count: number;
  canReview: boolean;
}

interface ReviewForm {
  customerName: string;
  rating: number;
  title: string;
  body: string;
}

const initialForm: ReviewForm = {
  customerName: "",
  rating: 5,
  title: "",
  body: "",
};


export function Reviews({ sku }: { sku: string }) {
  const qc = useQueryClient();

  const [form, setForm] = useState<ReviewForm>(initialForm);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState("");

  useEffect(() => {
    return () => {
      photoPreviews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [photoPreviews]);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["reviews", sku],
    enabled: Boolean(sku),
    queryFn: async () =>
      (
        await api<ReviewResponse>(
          `/api/v1/reviews?sku=${encodeURIComponent(sku)}`
        )
      ).data,
  });

  const selectPhotos = (files: FileList | null) => {
    if (!files) return;

    const selected = Array.from(files);

    if (selected.length > 5) {
      setPhotoError("You can upload a maximum of 5 photos.");
      return;
    }

    if (
      selected.some(
        (file) =>
          !["image/jpeg", "image/png", "image/webp"].includes(file.type)
      )
    ) {
      setPhotoError("Only JPEG, PNG and WebP images are allowed.");
      return;
    }

    if (selected.some((file) => file.size > 5 * 1024 * 1024)) {
      setPhotoError("Each photo must be under 5 MB.");
      return;
    }

    setPhotoError("");
    setPhotos(selected);
    setPhotoPreviews(selected.map((file) => URL.createObjectURL(file)));
  };

  const removePhoto = (index: number) => {
    setPhotos((current) => current.filter((_, i) => i !== index));
    setPhotoPreviews((current) => current.filter((_, i) => i !== index));
  };

  const submit = useMutation({
    mutationFn: async (values: ReviewForm) => {
      let images: string[] = [];

      if (photos.length) {
        const formData = new FormData();
        formData.append("sku", sku);
        photos.forEach((photo) => formData.append("files", photo));

        const response = await fetch("/api/v1/reviews/images", {
          method: "POST",
          body: formData,
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            result?.message ||
              result?.error?.message ||
              "Photo upload failed."
          );
        }

        images = result?.data?.images ?? result?.images ?? [];

        if (images.length !== photos.length) {
          throw new Error("Photo upload did not return all image URLs.");
        }
      }

      return api("/api/v1/reviews", {
        method: "POST",
        json: { sku, ...values, images },
      });
    },

    onSuccess: () => {
      setForm(initialForm);
      setPhotos([]);
      setPhotoPreviews([]);
      setPhotoError("");

      qc.invalidateQueries({ queryKey: ["reviews", sku] });
    },
  });

  const canReview = data?.canReview === true;

  return (
    <section
      id="reviews"
      className="mt-16 border-y-2 border-line bg-white py-12"
    >
      <div className="mx-auto max-w-6xl px-4">
        <div className="mb-8">
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.2em] text-olive">
            Your experience matters
          </p>

          <h2 className="text-3xl font-bold text-ink">
            Customer Reviews
          </h2>

          <p className="mt-3 text-sm text-muted">
            Share your experience and help other customers discover this product.
          </p>

          {data && data.count > 0 && (
            <div className="mt-4 flex items-center gap-3">
              <Stars n={Math.round(data.avg)} />
              <span className="font-semibold">
                {data.avg.toFixed(1)} / 5
              </span>
              <span className="text-sm text-muted">
                ({data.count} reviews)
              </span>
            </div>
          )}
        </div>

        {/* Show the review form only after delivery is confirmed */}
        {isLoading ? (
          <div className="mb-8 rounded-xl border border-line bg-ivory/40 p-6">
            <p className="text-sm text-muted">
              Checking your review eligibility...
            </p>
          </div>
        ) : canReview ? (
          <div className="mb-8 rounded-xl border border-line bg-ivory/40 p-6">
            <h3 className="mb-5 text-xl font-semibold text-ink">
              Write Your Product Review
            </h3>

            <form
              className="grid gap-5 md:grid-cols-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit.mutate(form);
              }}
            >
              <Field label="Your name">
                <Input
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="name"
                  value={form.customerName}
                  onChange={(e) =>
                    setForm({ ...form, customerName: e.target.value })
                  }
                  placeholder="Enter your name"
                />
              </Field>

              <Field label="Your rating">
                <div className="flex gap-2 pt-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      type="button"
                      key={n}
                      onClick={() => setForm({ ...form, rating: n })}
                      aria-label={`Rate ${n} stars`}
                      aria-pressed={form.rating === n}
                    >
                      <Star
                        className={`h-7 w-7 ${
                          n <= form.rating
                            ? "fill-gold text-gold"
                            : "text-line"
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </Field>

              <Field label="Review title (optional)">
                <Input
                  maxLength={120}
                  value={form.title}
                  onChange={(e) =>
                    setForm({ ...form, title: e.target.value })
                  }
                  placeholder="Summarise your experience"
                />
              </Field>

              <div className="md:col-span-2">
                <Field label="Your review">
                  <Textarea
                    required
                    minLength={10}
                    maxLength={2000}
                    value={form.body}
                    onChange={(e) =>
                      setForm({ ...form, body: e.target.value })
                    }
                    placeholder="Tell us what you think about this product..."
                  />
                </Field>
              </div>

              <div className="md:col-span-2">
                <label className="mb-2 block text-sm font-medium text-ink">
                  Add product photos (maximum 5, 5 MB each)
                </label>

                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={submit.isPending}
                  onChange={(e) => {
                    selectPhotos(e.target.files);
                    e.target.value = "";
                  }}
                  className="block w-full text-sm text-muted file:mr-4 file:rounded-md file:border-0 file:bg-olive file:px-4 file:py-2 file:text-white"
                />

                {photoError && (
                  <p role="alert" className="mt-2 text-sm text-red-700">
                    {photoError}
                  </p>
                )}

                {photoPreviews.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-3">
                    {photoPreviews.map((url, index) => (
                      <div key={url} className="relative">
                        <img
                          src={url}
                          alt={`Review photo ${index + 1}`}
                          className="h-24 w-24 rounded-lg border border-line object-cover"
                        />

                        <button
                          type="button"
                          onClick={() => removePhoto(index)}
                          disabled={submit.isPending}
                          aria-label={`Remove photo ${index + 1}`}
                          className="absolute -right-2 -top-2 rounded-full bg-red-600 p-1 text-white"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-2">
                <Button
                  type="submit"
                  loading={submit.isPending}
                  disabled={submit.isPending || !!photoError}
                >
                  Submit Review
                </Button>

                <p className="mt-3 text-xs text-muted">
                  Your review and photos will become visible after admin approval.
                </p>
              </div>

              {submit.isSuccess && (
                <p className="md:col-span-2 rounded-md bg-green-50 p-3 text-sm text-green-800">
                  Thank you! Your review has been submitted and is awaiting approval.
                </p>
              )}

              {submit.isError && (
                <p role="alert" className="md:col-span-2 text-sm text-red-700">
                  {(submit.error as Error).message ||
                    "Unable to submit your review."}
                </p>
              )}
            </form>
          </div>
        ) : (
          <div className="mb-8 rounded-xl border border-line bg-ivory/40 p-6">
            <h3 className="text-lg font-semibold text-ink">
              Enjoying your purchase?
            </h3>

            <p className="mt-2 text-sm text-muted">
              You can share your experience and write a review once your
              product order has been successfully delivered.
            </p>
          </div>
        )}

        <div className="mt-10">
          <h3 className="mb-5 text-xl font-semibold text-ink">
            Customer Experiences
          </h3>

          {isLoading && (
            <p className="text-sm text-muted">Loading reviews...</p>
          )}

          {isError && (
            <p role="alert" className="text-sm text-red-700">
              Could not load reviews: {(error as Error).message}
            </p>
          )}

          {!isLoading && !isError && data?.items.length === 0 && (
            <p className="text-sm text-muted">
              No approved reviews yet.
            </p>
          )}

          <ul className="grid gap-6 md:grid-cols-2">
            {data?.items.map((review) => (
              <li
                key={review.id}
                className="rounded-lg border border-line bg-white p-5"
              >
                <div className="flex items-center justify-between gap-2">
                  <Stars n={review.rating} />

                  {review.isVerifiedPurchase && (
                    <span className="text-xs uppercase tracking-wider text-olive">
                      Verified purchase
                    </span>
                  )}
                </div>

                {review.title && (
                  <p className="mt-3 font-semibold">{review.title}</p>
                )}

                <p className="mt-2 text-sm text-ink/80">
                  {review.body}
                </p>

                {review.images && review.images.length > 0 && (
                  <div className="mt-4 flex flex-wrap gap-3">
                    {review.images.map((url, index) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img
                          src={url}
                          alt={`Photo shared by ${review.customerName}, ${index + 1}`}
                          loading="lazy"
                          className="h-28 w-28 rounded-lg border border-line object-cover"
                        />
                      </a>
                    ))}
                  </div>
                )}

                <p className="mt-3 text-xs text-muted">
                  {review.customerName}
                  {review.createdAt &&
                    ` · ${new Date(review.createdAt).toLocaleDateString(
                      "en-IN",
                      {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }
                    )}`}
                </p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Stars({ n }: { n: number }) {
  return (
    <span className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`h-4 w-4 ${
            i <= n ? "fill-gold text-gold" : "text-line"
          }`}
        />
      ))}
    </span>
  );
}
