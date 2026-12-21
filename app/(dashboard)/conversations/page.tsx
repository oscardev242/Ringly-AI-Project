import { redirect } from "next/navigation";

// Conversations is now part of the Customer Base page — keep this route
// alive as a redirect so any existing bookmark/link still lands somewhere.
export default function ConversationsRedirect() {
  redirect("/customers");
}
