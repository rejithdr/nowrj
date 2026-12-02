import type { Metadata } from "next";
import { CONTACT_EMAIL, GRIEVANCE_OFFICER, LegalPage } from "../lib/legal";

export const metadata: Metadata = { title: "Privacy Policy · NowRJ" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" effective="2 December 2026">
      <p>
        NowRJ (nowrj.com) connects radio listeners with RJs and their programmes. It is run by <strong>Now On FM</strong>,
        a partnership firm in India (&ldquo;we&rdquo;, &ldquo;us&rdquo;). This policy explains what personal data we collect,
        why, and the choices you have. We follow India&rsquo;s Digital Personal Data Protection Act, 2023.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li><strong>When you sign in with Google:</strong> your name, email address, profile photo and Google account ID. We never see your Google password.</li>
        <li><strong>What you do on NowRJ:</strong> RJs you follow, Likes and Fires you give, song requests (song, artist and any message you write), and taps on a programme&rsquo;s call button.</li>
        <li><strong>If you ask for a call back:</strong> your phone number and an optional note, so the studio can call you during that show. Only the show&rsquo;s RJs and the station staff who manage programmes see the number, and we delete it after 30 days. The station can see how many requests, call taps and call backs you have made with it.</li>
        <li><strong>What you follow:</strong> the programmes and RJs you follow, so we can show their shows first.</li>
        <li><strong>If you share one of your requests or dedications:</strong> we make a link to it. Anyone with that link sees what you sent, the programme and the name you agreed may be read on air (or &ldquo;A listener&rdquo;). We never show it if you asked for it not to be read on air. The link stops working when you delete your account.</li>
        <li><strong>If you ask to take part in a programme or nominate someone:</strong> your phone number (and, for a nomination, the name and phone number of the person you nominate, and why). These are kept encrypted, shown only to that programme&rsquo;s team (its RJs, station and network office), and the phone numbers are deleted after 30 days. A nominated person is called first and nothing about them goes on air unless they agree. If they decline, we keep a scrambled code of their number (not the number) so they are not nominated for that programme again.</li>
        <li><strong>If you tap &ldquo;I&rsquo;m interested&rdquo; on an ad:</strong> either your name and the phone number you enter, shared with that one business only after you tick that you agree, or your name and the messages you exchange with the business inside NowRJ. The business sees these on its NowRJ dashboard. The phone number is deleted after 90 days, or straight away if you stop the enquiry; the business may have noted it before then. Stations see only how many people were interested.</li>
        <li><strong>Private messages to a programme:</strong> what you write and the team&rsquo;s replies, seen only by you and that programme&rsquo;s RJs, station and network office.</li>
        <li><strong>If you are an RJ:</strong> your RJ name, photo, phone and email, the programmes and schedules you publish, your station, referrals and vouches.</li>
        <li><strong>If you represent a station:</strong> the station&rsquo;s details and contact phone and email, and the actions you take for the station.</li>
        <li><strong>If you contact us about advertising:</strong> your name, company, phone or email and your message, used only to reply.</li>
        <li><strong>Technical data:</strong> a sign-in cookie that keeps you signed in, and a random ID stored on your phone when you open NowRJ, so we count each phone once (for example when you tap Like, Fire or Call while signed out). That ID does not say who you are; if you later sign in on that phone, your likes move to your account. We also use it to count, once a day, whether that phone opened NowRJ, tapped something, was asked to sign in, signed in or sent a message, and which ads it opened. These counts help us and the stations see whether NowRJ is useful; they carry no name. We do not use advertising or tracking cookies.</li>
      </ul>

      <h2>Why we use it</h2>
      <ul>
        <li>To run your account and show you the right pages and dashboards.</li>
        <li>To show RJs and stations how their programmes are doing: follower, reaction, call-tap and song-request numbers. Song requests, including your name and message, are shown to the RJ and station of that show.</li>
        <li>To verify RJs and stations and to prevent fake accounts and abuse.</li>
        <li>To run the referral programme and, once Now On FM launches, to calculate any revenue share.</li>
        <li>To keep the service secure and to meet legal obligations.</li>
      </ul>
      <p>We do not sell your personal data, and we do not use it for third-party advertising.</p>

      <h2>Who can see it</h2>
      <ul>
        <li><strong>Public:</strong> verified RJ profiles, programmes, schedules and total reaction counts.</li>
        <li><strong>RJs and stations:</strong> engagement numbers for their own programmes, song requests made to their shows, and requests to take part, nominations and private messages sent to their programmes. For a network programme, its network&rsquo;s office sees these too.</li>
        <li><strong>Service providers:</strong> Amazon Web Services hosts NowRJ in Mumbai, India, and Google provides sign-in. They process data only for us.</li>
        <li><strong>Authorities:</strong> only when the law requires it.</li>
      </ul>

      <h2>Cookies and what we keep on your phone</h2>
      <p>
        NowRJ uses only its own cookies. We use no advertising, social media or analytics cookies from other companies, and
        we do not track you on other websites.
      </p>
      <ul>
        <li><strong>Sign-in cookie</strong> (<code>connect.sid</code>): keeps you signed in. It holds a random code, not your details, and lasts until you sign out, or 7 days at most. NowRJ cannot keep you signed in without it.</li>
        <li><strong>Phone ID</strong> (<code>nowrj_device</code>): a random ID so we count each phone once, for example one Like per phone while signed out, and the daily pilot counts described above. It does not say who you are and lasts up to 400 days. You can clear it at any time by clearing this site&rsquo;s cookies in your browser; NowRJ still works.</li>
        <li><strong>Small notes in your browser</strong> that never leave your phone except when you send a form: the page to return to after you sign in, whether you have already been asked to sign in today, your last choice of name for on-air reading, and the phone number you last used for a call back, so the forms remember them.</li>
      </ul>
      <p>
        If we ever add cookies that are not needed to run NowRJ, we will ask you first and you will be able to say no.
      </p>

      <h2>How long we keep it</h2>
      <p>
        We keep your data while your account is open. When you delete your account, your personal data is erased straight
        away (see below). Copies in our encrypted backups are overwritten within 30 days. Two records are kept after
        deletion because the law or other people rely on them: our security activity log (who did what, kept for
        accountability), and business records an advertiser or station gave us themselves, such as a signed ad consent.
      </p>

      <h2>Your rights</h2>
      <ul>
        <li><strong>Access and correction:</strong> download a copy of your data at any time from <a href="/account">Account settings</a> (&ldquo;Download my data&rdquo;), change your name there, or ask us to correct anything else.</li>
        <li><strong>Deletion:</strong> delete your account at any time from <a href="/account">Account settings</a>. Your name, email, photo, follows, roles and the messages you wrote with song requests are erased. Your Likes, Fires, call taps and requested songs stay in the shows&rsquo; totals, but no longer identify you. If you are an RJ, your profile becomes &ldquo;Former RJ&rdquo; and is hidden; programmes owned by a station stay with that station.</li>
        <li><strong>Withdraw consent:</strong> deleting your account withdraws your consent to processing.</li>
        <li><strong>Nominate:</strong> name someone to exercise these rights if you die or become unable to.</li>
        <li><strong>Complain:</strong> contact our Grievance Officer below. If you are not satisfied, you can approach the Data Protection Board of India.</li>
      </ul>

      <h2>Age</h2>
      <p>NowRJ accounts are only for people aged 18 and over. We ask everyone to confirm their age the first time they sign in, and we record that answer and when it was given. If someone says they are under 18, or we learn that they are, we delete the account and its personal data. Listening and browsing without an account collects no personal data.</p>

      <h2>Security</h2>
      <p>Data is sent over HTTPS, stored on servers in India, and access is limited to the people who run NowRJ.</p>

      <h2>Changes</h2>
      <p>If we change this policy we will update the date above, and tell you on the site when the change is significant.</p>

      <h2>Contact and Grievance Officer</h2>
      <p>
        For questions about your data, to use your rights, or to complain, contact our Grievance Officer. We reply within 30 days.
      </p>
      <address className="mt-3 not-italic">
        <strong>{GRIEVANCE_OFFICER.name}</strong>, Grievance Officer
        <br />
        {GRIEVANCE_OFFICER.role}
        <br />
        {GRIEVANCE_OFFICER.address}
        <br />
        Email: <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
      </address>
    </LegalPage>
  );
}
