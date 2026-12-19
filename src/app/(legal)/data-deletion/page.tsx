import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Delete your data · AutoPulse",
  description: "How to ask AutoPulse to delete your data, including Facebook Messenger and Instagram messages.",
};

const EMAIL = "support@autopulse.ai";

// The "Data deletion" address in our Meta app (App settings → Basic). Same look as Terms and Privacy.
export default function Page() {
  return (
    <>
      <header className="legal-head">
        <a href="/login" className="legal-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/assets/logo.svg" alt="" width="28" height="28" /> AutoPulse
        </a>
        <nav><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/contact">Contact</a></nav>
      </header>
      <main className="legal">
        <h1>Delete your data</h1>
        <p>
          Car dealerships use AutoPulse Connect to answer messages sent to their website chat, Facebook Page and
          Instagram account. You can ask us to delete the data we hold about you.
        </p>

        <h2>If you messaged a dealership</h2>
        <p>
          Email <a href={`mailto:${EMAIL}?subject=Delete%20my%20data`}>{EMAIL}</a> with the subject “Delete my data”
          and tell us:
        </p>
        <ul>
          <li>the name of the dealership you messaged;</li>
          <li>where you messaged it: Facebook Messenger, Instagram or the website chat;</li>
          <li>your name on Facebook, or your Instagram username;</li>
          <li>the phone number or email you gave the dealership, if any.</li>
        </ul>
        <p>Please don’t send passwords or ID documents. We may ask a question to make sure the data is yours.</p>

        <h2>What we delete</h2>
        <p>
          From AutoPulse Connect: your chats and the files in them, your name and profile photo, your contact details, and
          the enquiries and appointments linked to them. Deletion is permanent.
        </p>
        <p>
          This does not delete messages from your own Facebook or Instagram account, or records the dealership keeps in
          its other systems. Ask the dealership, Facebook or Instagram about those.
        </p>

        <h2>If you are a dealership</h2>
        <p>
          To remove our access to your Facebook Page or Instagram account, sign in and open Settings → Facebook &amp;
          Instagram, then choose <strong>Disconnect</strong>. This deletes the saved login and stops new messages from
          arriving. Earlier chats stay in your inbox; email us if you want those deleted too.
        </p>
        <p>
          You can also remove AutoPulse in your Facebook settings, under Business integrations.
        </p>

        <p>See also our <a href="/privacy">Privacy Policy</a>.</p>
      </main>
      <nav className="auth-footer" aria-label="AutoPulse">
        <a href="/login">Sign in</a><a href="/contact">Contact</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a>
        <a href="/data-deletion">Delete your data</a>
      </nav>
    </>
  );
}
