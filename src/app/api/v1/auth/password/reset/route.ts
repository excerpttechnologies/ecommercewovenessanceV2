import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { parseBody } from "@/lib/api/body";
import { fail, handler, ok } from "@/lib/api/response";
import { clientKey, rateLimit } from "@/lib/api/rate-limit";
import { getWebConnection } from "@/lib/db";
import { verifyWhatsAppOTP } from "@/lib/otp";
import { CustomerAccountModel } from "@/models/web/commerce.models";
import { getCustomers } from "@/repositories";

export const dynamic = "force-dynamic";

/**
 * POST /api/v1/auth/password/reset — set a new email/password credential after
 * proving ownership of the customer's WhatsApp number with an OTP.
 *
 * Only customers who already have an email + password account can use it; a
 * WhatsApp-only customer is pointed at the OTP login instead.
 */
export const POST = handler(async (req: NextRequest) => {
  const b = await parseBody(
    req,
    z.object({
      mobile: z.string().trim().min(4).max(24),
      countryCode: z.string().trim().regex(/^\d{1,3}$/).optional(),
      code: z.string().regex(/^\d{6}$/),
      password: z.string().min(8).max(72), // bcrypt ignores bytes past 72
    }),
  );
  if (!b.ok) return b.res;

  const limit = rateLimit(clientKey(req, "password-reset"), 10, 10 * 60_000);
  if (!limit.ok) {
    return fail("RATE_LIMITED", "Too many reset attempts. Please wait a few minutes and try again.", 429, {
      retryAfterSeconds: limit.retryAfterSeconds,
    });
  }

  // Check without consuming so a wrong code is counted on the OTP row, and the
  // code is only spent once the account is known to exist.
  const checked = await verifyWhatsAppOTP(b.data.mobile, b.data.code, b.data.countryCode, { consume: false });
  if (!checked.ok) {
    if (checked.reason === "TOO_MANY_ATTEMPTS") {
      return fail("OTP_TOO_MANY_ATTEMPTS", "Too many incorrect attempts. Request a new code.", 429);
    }
    if (checked.reason === "EXPIRED") return fail("OTP_EXPIRED", "This OTP has expired. Request a new code.", 401);
    return fail("OTP_INVALID", "Incorrect or expired OTP.", 401);
  }

  const customer = await getCustomers().getByMobile(checked.mobile!);
  const Accounts = CustomerAccountModel(await getWebConnection());
  const account = customer ? await Accounts.findOne({ customerId: customer.id }) : null;
  if (!account) {
    return fail(
      "NO_PASSWORD_ACCOUNT",
      "This WhatsApp number isn't linked to an email and password login. Continue with WhatsApp instead.",
      404,
    );
  }

  const consumed = await verifyWhatsAppOTP(b.data.mobile, b.data.code, b.data.countryCode);
  if (!consumed.ok) return fail("OTP_INVALID", "Incorrect or expired OTP.", 401);

  await Accounts.updateOne(
    { _id: account._id },
    {
      $set: {
        passwordHash: await bcrypt.hash(b.data.password, 10),
        failedAttempts: 0,
        lockedUntil: null,
      },
    },
  );

  return ok({ email: account.email });
});
