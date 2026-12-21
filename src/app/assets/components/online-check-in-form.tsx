"use client";

import { useState } from "react";
import { getCountries } from "libphonenumber-js";
import Text from "@/app/assets/components/text";
import { useLanguage } from "@/app/assets/hooks/useLanguage";
import { sendGuestRegistrationEmail } from "@/app/assets/actions/sendGuestRegistrationEmail";
import { MAX_COUNTED_GUESTS } from "@/app/assets/configs/constants/bookingConfig";
import type {
  GuestCategory,
  GuestRegistration,
  GuestRegistrationSubmission,
} from "@/app/assets/configs/types/guestRegistrationTypes";

function createGuest(category: GuestCategory): GuestRegistration {
  return {
    category,
    fullName: "",
    gender: "",
    personalId: "",
    birthDate: "",
    documentType: "identity-card",
    documentNumber: "",
    citizenship: "",
  };
}

function resizeGuests(
  guests: GuestRegistration[],
  counts: Pick<GuestRegistrationSubmission, "adults" | "children" | "babies">,
): GuestRegistration[] {
  return (
    [
      ["adult", counts.adults],
      ["child", counts.children],
      ["baby", counts.babies],
    ] as const
  ).flatMap(([category, count]) => {
    const existing = guests.filter((guest) => guest.category === category);
    return Array.from({ length: count }, (_, index) =>
      existing[index] ?? createGuest(category),
    );
  });
}

export default function OnlineCheckInForm() {
  const { language, translate } = useLanguage();
  const locale = language === "bg" ? "bg" : "en";
  const displayCountryName = new Intl.DisplayNames([locale], { type: "region" });
  const countries = getCountries()
    .map((country) => ({
      code: country,
      name: displayCountryName.of(country) ?? country,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const [form, setForm] = useState<GuestRegistrationSubmission>(() => ({
    adults: 1,
    children: 0,
    babies: 0,
    guestDetails: [createGuest("adult")],
  }));
  const [step, setStep] = useState<1 | 2>(1);
  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");

  function changeCount(category: "adults" | "children" | "babies", amount: number) {
    setForm((current) => {
      const nextCount = current[category] + amount;
      if (!Number.isSafeInteger(nextCount) || nextCount < 0) return current;
      if (
        !Number.isSafeInteger(
          current.adults + current.children + current.babies + amount,
        )
      ) {
        return current;
      }
      if (
        category !== "babies" &&
        current.adults + current.children + amount > MAX_COUNTED_GUESTS
      ) {
        return current;
      }
      const counts = { ...current, [category]: nextCount };
      return {
        ...counts,
        guestDetails: resizeGuests(current.guestDetails, counts),
      };
    });
  }

  function updateGuest(index: number, patch: Partial<GuestRegistration>) {
    setForm((current) => ({
      ...current,
      guestDetails: current.guestDetails.map((guest, guestIndex) =>
        guestIndex === index ? { ...guest, ...patch } : guest,
      ),
    }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    setErrorMessage("");
    const result = await sendGuestRegistrationEmail(form);
    if (result.ok) {
      setStatus("success");
    } else {
      setStatus("error");
      setErrorMessage(result.error ?? "The check-in details could not be sent.");
    }
  }

  if (status === "success") {
    return (
      <div className="rounded-xl border border-green-200 bg-green-50 p-6 text-green-800">
        <p className="font-semibold">
          <Text bg="Данните за регистрация са изпратени успешно.">Check-in details sent successfully.</Text>
        </p>
        <p className="mt-2 text-sm">
          <Text bg="Изпратихме данните за регистрация на домакина.">The guest registration details have been sent to the host.</Text>
        </p>
      </div>
    );
  }

  const totalGuests = form.adults + form.children + form.babies;

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-xl border border-[var(--border)] bg-white p-6"
    >
      <div>
        <p className="text-sm font-semibold text-[var(--accent)]">
          {step === 1 ? <Text bg="Стъпка 1 от 2">Step 1 of 2</Text> : <Text bg="Стъпка 2 от 2">Step 2 of 2</Text>}
        </p>
        <h2 className="mt-1 text-xl font-semibold text-[var(--foreground)]">
          {step === 1 ? (
            <Text bg="Изберете броя гости">Choose the number of guests</Text>
          ) : (
            <Text bg="Данни за регистрация на гостите">Guest registration details</Text>
          )}
        </h2>
        {step === 1 && (
          <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <Text bg="Задължително е да попълните данните за регистрация на всеки гост — възрастен и дете, включително бебета.">
              Registration details are required for every guest—adults, children, and babies.
            </Text>
          </p>
        )}
      </div>

      {step === 1 ? (
        <div className="space-y-3">
          {([
            ["adults", translate("Adults", "Възрастни"), translate("Ages 13+", "Възраст: 13+")],
            ["children", translate("Children", "Деца"), translate("Ages 2-12", "Възраст: 2-12")],
            ["babies", translate("Babies", "Бебета"), translate("Under 2", "Под 2 години")],
          ] as const).map(([category, label, age]) => {
            const count = form[category];
            const atMaximum =
              category !== "babies" &&
              form.adults + form.children >= MAX_COUNTED_GUESTS;
            return (
              <div key={category} className="flex items-center justify-between gap-4 rounded-lg border border-[var(--border)] p-3">
                <div>
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-[var(--muted)]">{age}</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    aria-label={translate(`Decrease ${label}`, `Намаляване: ${label.toLocaleLowerCase(locale)}`)}
                    disabled={count <= 0}
                    onClick={() => changeCount(category, -1)}
                    className="size-8 rounded-full border border-[var(--border)] text-lg disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    −
                  </button>
                  <output className="min-w-5 text-center" aria-label={`${label}: ${count}`}>
                    {count}
                  </output>
                  <button
                    type="button"
                    aria-label={translate(`Increase ${label}`, `Увеличаване: ${label.toLocaleLowerCase(locale)}`)}
                    disabled={atMaximum || (category === "babies" && count >= Number.MAX_SAFE_INTEGER)}
                    onClick={() => changeCount(category, 1)}
                    className="size-8 rounded-full border border-[var(--border)] text-lg disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
            );
          })}
          <p className="text-xs text-[var(--muted)]">
            <Text bg="Възрастните и децата са общо до 7. Бебетата не се включват в този лимит.">
              Adults and children are limited to 7 combined. Babies are not included in this limit.
            </Text>
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {form.guestDetails.map((guest, index) => {
            const categoryLabel =
              guest.category === "adult"
                ? translate("Adult", "Възрастен")
                : guest.category === "child"
                  ? translate("Child", "Дете")
                  : translate("Baby", "Бебе");
            const guestNumber =
              form.guestDetails
                .slice(0, index)
                .filter((entry) => entry.category === guest.category).length + 1;
            const isBulgarian = guest.citizenship === "BG";
            return (
              <fieldset
                key={`${guest.category}-${index}`}
                className="space-y-4 rounded-lg border border-[var(--border)] p-4"
              >
                <legend className="px-2 font-semibold text-[var(--foreground)]">
                  {categoryLabel} {guestNumber}
                </legend>
                <label className="block">
                  <span className="block text-sm font-medium">
                    <Text bg="Гражданство">Citizenship</Text>
                  </span>
                  <select
                    required
                    value={guest.citizenship}
                    onChange={(event) => {
                      const citizenship = event.target.value;
                      updateGuest(index, {
                        citizenship,
                        ...(isBulgarian !== (citizenship === "BG")
                          ? { personalId: "", birthDate: "" }
                          : {}),
                      });
                    }}
                    className="mt-1 w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                  >
                    <option value=""><Text bg="Изберете държава">Select a country</Text></option>
                    {countries.map(({ code, name }) => (
                      <option key={code} value={code}>{name}</option>
                    ))}
                  </select>
                </label>

                {guest.citizenship && (
                  <>
                    <label className="block">
                      <span className="block text-sm font-medium"><Text bg="Пълно име">Full name</Text></span>
                      <input
                        required
                        maxLength={300}
                        pattern=".+ .+"
                        title={translate(
                          "Enter the guest's full name with at least one space.",
                          "Въведете пълното име на госта с поне един интервал."
                        )}
                        autoComplete="off"
                        value={guest.fullName}
                        onChange={(event) => updateGuest(index, { fullName: event.target.value })}
                        className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                      />
                    </label>

                    <fieldset>
                      <legend className="text-sm font-medium"><Text bg="Пол">Gender</Text></legend>
                      <div className="mt-2 flex gap-5">
                        {(["male", "female"] as const).map((gender) => (
                          <label key={gender} className="flex items-center gap-2 text-sm">
                            <input
                              type="radio"
                              name={`guest-${index}-gender`}
                              required
                              checked={guest.gender === gender}
                              onChange={() => updateGuest(index, { gender })}
                              className="accent-[var(--accent)]"
                            />
                            <Text bg={gender === "male" ? "Мъж" : "Жена"}>
                              {gender === "male" ? "Male" : "Female"}
                            </Text>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block">
                        <span className="block text-sm font-medium">
                          {isBulgarian
                            ? <Text bg="ЕГН">Personal number (EGN)</Text>
                            : <Text bg="ЛНЧ">Personal number (LNCh)</Text>}
                        </span>
                        <input
                          inputMode="numeric"
                          required={isBulgarian || !guest.documentNumber}
                          pattern={isBulgarian ? "[0-9]{10}" : undefined}
                          title={isBulgarian ? translate("Enter a 10-digit EGN.", "Въведете ЕГН от 10 цифри.") : undefined}
                          maxLength={isBulgarian ? 10 : 30}
                          value={guest.personalId}
                          onChange={(event) => updateGuest(index, { personalId: event.target.value })}
                          className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                        />
                        {isBulgarian ? (
                          <span className="mt-1 block text-xs text-[var(--muted)]">
                            <Text bg="Датата на раждане ще бъде извлечена от ЕГН.">
                              Date of birth will be derived from the EGN.
                            </Text>
                          </span>
                        ) : (
                          <span className="mt-1 block text-xs text-[var(--muted)]">
                            <Text bg="Попълнете ЛНЧ или номер на документ за самоличност.">
                              Enter the LNCh or an identity document number.
                            </Text>
                          </span>
                        )}
                      </label>
                      {!isBulgarian && (
                      <label className="block">
                        <span className="block text-sm font-medium"><Text bg="Дата на раждане">Date of birth</Text></span>
                        <input
                          type="date"
                          required
                          max={new Date().toISOString().slice(0, 10)}
                          value={guest.birthDate}
                          onChange={(event) => updateGuest(index, { birthDate: event.target.value })}
                          className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                        />
                      </label>
                      )}
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="block">
                        <span className="block text-sm font-medium"><Text bg="Вид документ">Document type</Text></span>
                        <select
                          required={isBulgarian || Boolean(guest.documentNumber)}
                          value={guest.documentType}
                          onChange={(event) =>
                            updateGuest(index, {
                              documentType: event.target.value as GuestRegistration["documentType"],
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                        >
                          <option value=""><Text bg="Изберете вид документ">Select document type</Text></option>
                          <option value="identity-card"><Text bg="Лична карта">Identity card</Text></option>
                          <option value="passport"><Text bg="Паспорт">Passport</Text></option>
                          <option value="residence-permit"><Text bg="Разрешение за пребиваване">Residence permit</Text></option>
                          <option value="other"><Text bg="Друго">Other</Text></option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="block text-sm font-medium"><Text bg="Номер на документ">Document number</Text></span>
                        <input
                          required={isBulgarian || !guest.personalId}
                          maxLength={50}
                          value={guest.documentNumber}
                          onChange={(event) => updateGuest(index, { documentNumber: event.target.value })}
                          className="mt-1 w-full rounded-lg border border-[var(--border)] px-3 py-2 focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                        />
                      </label>
                    </div>

                  </>
                )}
              </fieldset>
            );
          })}
        </div>
      )}

      {status === "error" && (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{errorMessage}</p>
      )}

      {step === 2 && (
        <button
          type="button"
          onClick={() => setStep(1)}
          className="w-full rounded-lg border border-[var(--border)] py-3 font-medium text-[var(--foreground)] hover:bg-[var(--surface)]"
        >
          <Text bg="Назад към броя гости">Back to guest count</Text>
        </button>
      )}
      <button
        type={step === 1 ? "button" : "submit"}
        onClick={step === 1 ? () => setStep(2) : undefined}
        disabled={
          status === "sending" ||
          (step === 1 && totalGuests < 1) ||
          (step === 2 && totalGuests < 1)
        }
        className="w-full rounded-lg bg-[var(--accent-cta)] py-3 font-semibold text-white transition hover:bg-[var(--accent-cta-hover)] disabled:opacity-70"
      >
        {step === 1 ? (
          <Text bg="Продължете към данните за гостите">Continue to guest details</Text>
        ) : status === "sending" ? (
          <Text bg="Изпращане…">Sending…</Text>
        ) : (
          <Text bg="Изпратете данните за регистрация">Send registration details</Text>
        )}
      </button>
    </form>
  );
}
