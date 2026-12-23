// The exact checkbox disclosure Twilio's toll-free verification evidence
// names — stored verbatim in consent_text so the audit trail always shows
// precisely what the customer saw, never a paraphrase of it. Kept outside
// lib/actions/sms-consent-public.ts because a "use server" file may only
// export async server actions, and this is a plain sync string builder
// reused by that action and by its tests.
export function buildPublicOptInDisclosure(businessName: string): string {
  const name = businessName || "this business";
  return (
    `I agree to receive SMS messages from ${name} regarding service enquiries, missed calls, ` +
    `appointment confirmations, scheduling updates, job reminders and service notifications. ` +
    `Message frequency varies. Message and data rates may apply. Reply STOP to opt out or HELP ` +
    `for assistance. Consent is not a condition of purchase.`
  );
}
