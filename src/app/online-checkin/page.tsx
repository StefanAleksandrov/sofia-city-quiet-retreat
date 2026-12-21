import type { Metadata } from "next";
import Text from "@/app/assets/components/text";
import OnlineCheckInForm from "@/app/assets/components/online-check-in-form";

export const metadata: Metadata = {
  title: "Online check-in",
  description: "Submit guest details for online check-in at Sofia City Quiet Retreat.",
};

export default function OnlineCheckInPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <div className="mb-10">
        <h1 className="text-3xl font-bold text-[var(--foreground)]">
          <Text bg="Онлайн регистрация">Online check-in</Text>
        </h1>
        <p className="mt-2 text-[var(--muted)]">
          <Text bg="Попълнете данните за регистрация на всички гости, за да бъдат регистрирани в ЕСТИ.">
            Complete the registration details for all guests so they can be registered in ESTI.
          </Text>
        </p>
      </div>
      <OnlineCheckInForm />
    </div>
  );
}
