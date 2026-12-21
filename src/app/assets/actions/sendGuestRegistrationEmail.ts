"use server";

import { OAuth2Client } from "google-auth-library";
import { getCountries } from "libphonenumber-js";
import type {
  GuestDocumentType,
  GuestRegistration,
  GuestRegistrationSubmission,
} from "@/app/assets/configs/types/guestRegistrationTypes";
import {
  OWNER_EMAIL,
  PARTNER_EMAILS,
  SITE_NAME,
} from "@/app/assets/configs/constants/siteConfig";
import { MAX_COUNTED_GUESTS } from "@/app/assets/configs/constants/bookingConfig";

export async function sendGuestRegistrationEmail(
  data: GuestRegistrationSubmission,
): Promise<{ ok: boolean; error?: string }> {
  if (!isValidSubmission(data)) {
    return { ok: false, error: "Please check that every guest's details are complete and valid." };
  }

  const clientId = process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN;
  if (!clientId || !clientSecret || !refreshToken) {
    return {
      ok: false,
      error:
        "Email is not configured. Please set GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN.",
    };
  }

  const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
  const registrationRecords: {
    guest: GuestRegistration;
    birthDate: string;
  }[] = [];
  for (const guest of data.guestDetails) {
    const birthDate =
      guest.citizenship === "BG"
        ? getBirthDateFromEgn(guest.personalId)
        : guest.birthDate;
    if (!birthDate) {
      return {
        ok: false,
        error: "A valid date of birth could not be determined for every guest.",
      };
    }
    registrationRecords.push({ guest, birthDate });
  }

  const text = [
    `Online check-in guest registration for ${SITE_NAME}`,
    "",
    `Adults: ${data.adults}`,
    `Children: ${data.children}`,
    `Babies: ${data.babies}`,
    `Total guests: ${data.guestDetails.length}`,
    ...registrationRecords.flatMap(({ guest, birthDate }, index) => [
      "",
      `Guest ${index + 1} (${guest.category})`,
      `Nationality: ${guest.citizenship === "BG" ? "Bulgarian" : "Foreign"}`,
      `Citizenship: ${countryNames.of(guest.citizenship) ?? guest.citizenship}`,
      `Full name: ${guest.fullName.trim()}`,
      `Gender: ${guest.gender}`,
      `${guest.citizenship === "BG" ? "EGN" : "LNCh"}: ${guest.personalId.trim() || "(not provided)"}`,
      `Date of birth: ${birthDate}`,
      `Document type: ${getDocumentTypeLabel(guest.documentType) || "(not provided)"}`,
      `Document number: ${guest.documentNumber.trim() || "(not provided)"}`,
    ]),
  ].join("\n");
  const subject = `ONLINE CHECK-IN - ${data.guestDetails.length} guest${data.guestDetails.length === 1 ? "" : "s"} - ${SITE_NAME}`;
  const oauth2Client = new OAuth2Client(clientId, clientSecret);
  oauth2Client.setCredentials({ refresh_token: refreshToken });
  const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
  const encodedText = Buffer.from(text, "utf8")
    .toString("base64")
    .match(/.{1,76}/g)
    ?.join("\r\n");
  const rawMessage = [
    `From: ${OWNER_EMAIL}`,
    `To: ${OWNER_EMAIL}`,
    ...(PARTNER_EMAILS.length > 0
      ? [`Cc: ${PARTNER_EMAILS.join(", ")}`]
      : []),
    `Subject: ${encodedSubject}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    encodedText ?? "",
  ].join("\r\n");

  try {
    const { token } = await oauth2Client.getAccessToken();
    if (!token) {
      return { ok: false, error: "Gmail did not provide an access token." };
    }

    const response = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          raw: Buffer.from(rawMessage, "utf8").toString("base64url"),
        }),
      },
    );
    const responseText = await response.text();
    let responseBody: unknown;
    if (responseText) {
      try {
        responseBody = JSON.parse(responseText);
      } catch {
        return {
          ok: false,
          error: `Gmail returned an invalid response (HTTP ${response.status}).`,
        };
      }
    }

    if (!response.ok) {
      return {
        ok: false,
        error:
          getGmailApiError(responseBody) ??
          `Gmail API request failed (HTTP ${response.status}).`,
      };
    }
    if (!hasGmailMessageId(responseBody)) {
      return { ok: false, error: "Gmail did not confirm the email was sent." };
    }
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : "The guest registration email could not be sent through Gmail.",
    };
  }
}

function isValidSubmission(value: GuestRegistrationSubmission): boolean {
  if (
    !value ||
    !Number.isSafeInteger(value.adults) ||
    value.adults < 0 ||
    !Number.isSafeInteger(value.children) ||
    value.children < 0 ||
    value.adults + value.children > MAX_COUNTED_GUESTS ||
    !Number.isSafeInteger(value.babies) ||
    value.babies < 0 ||
    !Array.isArray(value.guestDetails)
  ) {
    return false;
  }

  const total = value.adults + value.children + value.babies;
  if (!Number.isSafeInteger(total) || total < 1 || value.guestDetails.length !== total) {
    return false;
  }
  if (!value.guestDetails.every(isGuestRegistration)) return false;

  const categoryCounts = value.guestDetails.reduce(
    (counts, guest) => {
      counts[guest.category] += 1;
      return counts;
    },
    { adult: 0, child: 0, baby: 0 },
  );
  return (
    categoryCounts.adult === value.adults &&
    categoryCounts.child === value.children &&
    categoryCounts.baby === value.babies
  );
}

function isGuestRegistration(value: unknown): value is GuestRegistration {
  if (typeof value !== "object" || value === null) return false;
  const guest = value as Record<string, unknown>;
  if (
    (guest.category !== "adult" && guest.category !== "child" && guest.category !== "baby") ||
    !isFullName(guest.fullName) ||
    (guest.gender !== "male" && guest.gender !== "female") ||
    typeof guest.personalId !== "string" ||
    guest.personalId.length > 30 ||
    typeof guest.birthDate !== "string" ||
    !isDocumentType(guest.documentType) ||
    typeof guest.documentNumber !== "string" ||
    guest.documentNumber.length > 50 ||
    typeof guest.citizenship !== "string"
  ) {
    return false;
  }

  if (!getCountries().some((country) => country === guest.citizenship)) {
    return false;
  }
  if (guest.citizenship === "BG") {
    return (
      getBirthDateFromEgn(guest.personalId) !== null &&
      isNonEmptyString(guest.documentNumber, 50) &&
      guest.documentType !== ""
    );
  }
  return (
    isValidBirthDate(guest.birthDate) &&
    (guest.personalId.trim().length > 0 ||
      guest.documentNumber.trim().length > 0) &&
    (guest.documentNumber.trim().length === 0 || guest.documentType !== "")
  );
}

function isNonEmptyString(value: unknown, maxLength: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= maxLength
  );
}

function isFullName(value: unknown): value is string {
  return isNonEmptyString(value, 300) && value.trim().includes(" ");
}

function isDocumentType(value: unknown): value is GuestDocumentType {
  return (
    value === "" ||
    value === "identity-card" ||
    value === "passport" ||
    value === "residence-permit" ||
    value === "other"
  );
}

function isValidBirthDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10)
  );
}

function getBirthDateFromEgn(egn: string): string | null {
  if (!/^\d{10}$/.test(egn)) return null;

  const yearPart = Number(egn.slice(0, 2));
  const monthCode = Number(egn.slice(2, 4));
  const day = Number(egn.slice(4, 6));
  let year: number;
  let month: number;

  if (monthCode >= 1 && monthCode <= 12) {
    year = 1900 + yearPart;
    month = monthCode;
  } else if (monthCode >= 21 && monthCode <= 32) {
    year = 1800 + yearPart;
    month = monthCode - 20;
  } else if (monthCode >= 41 && monthCode <= 52) {
    year = 2000 + yearPart;
    month = monthCode - 40;
  } else {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  const birthDate = date.toISOString().slice(0, 10);
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    isValidBirthDate(birthDate)
  )
    ? birthDate
    : null;
}

function getDocumentTypeLabel(type: GuestDocumentType): string {
  switch (type) {
    case "identity-card":
      return "Identity card";
    case "passport":
      return "Passport";
    case "residence-permit":
      return "Residence permit";
    case "other":
      return "Other";
    default:
      return "";
  }
}

function getGmailApiError(value: unknown): string | undefined {
  if (typeof value !== "object" || value === null || !("error" in value)) {
    return undefined;
  }
  const apiError = value.error;
  if (
    typeof apiError === "object" &&
    apiError !== null &&
    "message" in apiError &&
    typeof apiError.message === "string"
  ) {
    return apiError.message;
  }
  return undefined;
}

function hasGmailMessageId(value: unknown): value is { id: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string"
  );
}
