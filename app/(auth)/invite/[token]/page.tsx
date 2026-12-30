import Link from "next/link";
import { getInviteByToken } from "@/lib/actions/team";
import { RinglyMark } from "../../layout";
import { AcceptInviteForm } from "./accept-invite-form";

// This does a database lookup per request (the invite token), so it can't
// be prerendered as static — same reasoning as the dashboard pages' opt-out.
export const instant = false;

export default async function InviteAcceptPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const invite = await getInviteByToken(token);

  return (
    <main className="form-side">
      <Link className="brand" href="/">
        <RinglyMark />
        Ringly
      </Link>
      <div className="wrap">
        {invite ? (
          <>
            <h1>Join {invite.businessName}</h1>
            <p className="lead">
              {invite.inviteeName ? `Hi ${invite.inviteeName}, you've` : "You've"} been invited to join the team on
              Ringly. Set a password to create your own sign-in.
            </p>
            <AcceptInviteForm token={token} email={invite.email} />
          </>
        ) : (
          <>
            <h1>This invitation link isn&apos;t valid</h1>
            <p className="lead">
              It may have already been used, or the business owner may have revoked it. Ask them to send a new
              invite.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
