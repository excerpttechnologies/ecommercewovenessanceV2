import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireAdmin, getWebConnection, ReviewModel } = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getWebConnection: vi.fn(),
  ReviewModel: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAdmin }));
vi.mock("@/lib/db", () => ({ getWebConnection }));
vi.mock("@/models/web/commerce.models", () => ({ ReviewModel }));

const { GET } = await import("@/app/api/v1/admin/reviews/route");
const request = (query = "") => ({
  nextUrl: new URL(`http://localhost/api/v1/admin/reviews${query}`),
}) as never;

describe("GET /api/v1/admin/reviews", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireAdmin.mockResolvedValue({ id: "admin-1" });
    getWebConnection.mockResolvedValue({});

    ReviewModel.mockReturnValue({
      find: vi.fn(() => ({
        sort: vi.fn(() => ({
          skip: vi.fn(() => ({
            limit: vi.fn(() => ({
              lean: vi.fn().mockResolvedValue([]),
            })),
          })),
        })),
      })),
      countDocuments: vi.fn(async (filter?: Record<string, unknown>) => {
        if (!filter || Object.keys(filter).length === 0) return 10;
        if (filter.status === "pending") return 4;
        if (filter.status === "approved") return 5;
        if (filter.status === "rejected") return 1;
        return 10;
      }),
    });
  });

  it("returns live web review aggregates and identifies their source", async () => {
    const response = await GET(request("?status=all&q=silk&page=2&limit=20"));
    const body = await response.json();

    expect(requireAdmin).toHaveBeenCalledWith("reviews:moderate");
    expect(getWebConnection).toHaveBeenCalled();
    expect(ReviewModel).toHaveBeenCalledWith({});
    expect(body).toMatchObject({
      ok: true,
      data: [],
      meta: {
        source: "mongodb",
        total: 10,
        page: 2,
        limit: 20,
        summary: { pending: 4, approved: 5, rejected: 1 },
      },
    });
  });

  it("does not query ERP when admin authorization fails", async () => {
    requireAdmin.mockRejectedValue(Object.assign(new Error("Admin login required"), {
      status: 401,
      code: "UNAUTHENTICATED",
    }));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await GET(request());

    expect(response.status).toBe(401);
    expect(getWebConnection).not.toHaveBeenCalled();
    log.mockRestore();
  });
});
