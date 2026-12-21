export type GuestCategory = "adult" | "child" | "baby";
export type GuestGender = "" | "male" | "female";
export type GuestDocumentType =
  | ""
  | "identity-card"
  | "passport"
  | "residence-permit"
  | "other";

export interface GuestRegistration {
  category: GuestCategory;
  fullName: string;
  gender: GuestGender;
  personalId: string;
  birthDate: string;
  documentType: GuestDocumentType;
  documentNumber: string;
  citizenship: string;
}

export interface GuestRegistrationSubmission {
  adults: number;
  children: number;
  babies: number;
  guestDetails: GuestRegistration[];
}
