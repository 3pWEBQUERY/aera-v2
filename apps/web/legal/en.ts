import { legalTexts } from './types';

export const legalEn = legalTexts(({ operator, imprint, contact }) => ({
  updated: 'Last updated on',
  others: 'More legal texts',
  names: {
    impressum: 'Legal notice',
    datenschutz: 'Privacy',
    inhaltsrichtlinie: 'Content policy',
    nutzungsbedingungen: 'Terms of use',
  },
  pages: {
    impressum: {
      title: 'Legal notice',
      lead: 'Provider of Ovateo, operator of the platform and seller for purchases through Ovateo checkout.',
      sections: [
        {
          title: 'Provider and contracting party',
          body: imprint,
        },
        {
          title: 'Contact',
          body: [`Email: ${contact}`],
        },
        {
          title: 'Content by creators',
          body: [
            'Creators are responsible for their publications. You can [report a violation](/melden) of your rights or our [content policy](/inhaltsrichtlinie) without an account.',
          ],
        },
        {
          title: 'Images and films on the home page',
          body: [
            'Our home page includes AI-generated images, films and fictional profiles. These do not imply any promise of earnings or reach.',
          ],
        },
      ],
    },
    datenschutz: {
      title: 'Privacy policy',
      lead: 'Which data we process, why, who receives it and what you can decide.',
      sections: [
        {
          title: 'Who is responsible',
          body: [
            `The controller is ${operator}. For privacy requests contact ${contact}.`,
            'The Swiss Federal Act on Data Protection applies. We also comply with the EU General Data Protection Regulation (GDPR) where it applies to the processing in question.',
          ],
        },
        {
          title: 'Which data we process',
          body: [
            {
              list: [
                'Account details include email address, display name, picture, language, appearance, passkeys and second factor. Ovateo does not store a sign-in password.',
                'Sessions: IP address, browser and time of last use, so you can spot sign-ins that aren’t yours.',
                'Creators: date of birth, name and content of the page, and for people under 18 the name and email address of their legal guardian.',
                'Purchases: what you bought, amount, currency, receipts, and the brand and last four digits of the card. We never see the full card number.',
                'Use with an account: who you follow, comments, reactions, poll answers, messages, how far you have watched or listened and, while you are a member, on which days you visited the creator’s page. The creator only learns that you visit less than before. We delete these days after 90 days.',
                'Channels that creators link on Twitch, YouTube and Kick: see the section “Linked channels” below.',
                'We store uploads and prepare them for display. We remove camera metadata, including location, from the image versions we generate. Creators can keep internal notes about members.',
                'Reports, contact form requests and booking requests.',
                'Video calls: the time, the topic and when both sides were in the room. Picture and sound travel encrypted from browser to browser or through our server and are not recorded. If a creator connects a calendar, we only store when they are busy.',
                'Group sessions: the time, your spot and when you were in the room. Everyone in the group sees your name and whatever you share through your camera and microphone. Picture and sound travel encrypted from browser to browser or through our server and are not recorded.',
                'Downloads: when you download a protected file, it carries your name and a code. The creator can use it to see who downloaded it.',
                'Podcast feeds: when your personal link was last used and, for one day, from how many connections.',
                'Technical logs: our servers record requests with the IP address to detect errors and attacks.',
                'Authorised team members may read and reply to messages and attachments on behalf of a creator. Forum posts and paid questions are visible to the respective audience. People in a direct video call may see your IP address.',
                'We store progress and quiz scores. We count daily visits and clicks. Campaign links and referral codes can be linked to orders. Membership, purchases and changes in activity may trigger targeted offers, rewards or messages. Manage them in [Notifications](/konto/benachrichtigungen).',
                'We receive contact details from senders of gifts and invitations and from creators importing Patreon members. Optional profile imports from Instagram, Facebook, TikTok or X use a temporary token and retain the proposed link for ten minutes. Only saved links are published.',
              ],
            },
          ],
        },
        {
          title: 'Why, and on what legal basis',
          body: [
            {
              table: [
                ['Purpose', 'Basis'],
                ['Account, purchases, memberships, messages, payouts', 'Contract with you'],
                ['Receipts, accounting, taxes', 'Legal obligation'],
                [
                  'Protection against fraud, malware and prohibited content',
                  'Our legitimate interest and legal obligations',
                ],
                ['Emails about a creator’s new posts', 'Your consent when following'],
                [
                  'Emails when a creator goes live',
                  'Your consent when following, or your membership; you can unsubscribe at any time',
                ],
                ['Linked channels', 'Contract with the creator'],
                ['Notifications on your devices', 'Your consent when you turn them on'],
                ['Measuring how setup is used', 'Your voluntary consent'],
                ['Counting views without personal data', 'Our legitimate interest'],
              ],
            },
            'You can withdraw consent at any time in your [account](/konto/datenschutz) or with the link in the email.',
          ],
        },
        {
          title: 'Who receives your data',
          body: [
            {
              list: [
                'Creators see your interactions and purchases. Member lists show email addresses for members and followers who have opted in to emails. Creators fulfilling orders receive your name, email, delivery address, customisation, tracking and return details. Carriers receive the data needed for delivery.',
                'Viewers of a live stream: if a creator streams, they can show your display name and the amount when you tip, join or buy, including in a leaderboard. Your message with a tip can appear and be read aloud. A person who approves messages for the creator may see it first.',
                '[Stripe](https://stripe.com/privacy) handles payments, payouts, fraud prevention and identity checks for creators and legal guardians.',
                '[Resend](https://resend.com/legal/privacy-policy) receives the email address, subject and message for delivery and reports bounces and complaints.',
                'Google, Apple, Mozilla or Microsoft, if you turn on notifications. The company behind your browser delivers them. We encrypt the content so that only your device can read it.',
                'When a creator requests video highlights, our server transcribes the audio. [OpenAI](https://developers.openai.com/api/docs/guides/your-data) receives the timed text, which may include spoken personal details, without the recording.',
                'If you enable Astra, OpenAI receives your request, up to eight recent exchanges and relevant creator page content. Your browser may use its own services for speech recognition and read-aloud. Ovateo keeps your last 100 requests, replies and task statuses as text, without audio recordings. You can clear this history in Astra settings.',
                '[netcup GmbH](https://www.netcup.com/de/kontakt/datenschutzerklaerung) hosts our servers, files, database and backups in Germany.',
                'Once enabled, [Cloudflare](https://www.cloudflare.com/privacypolicy/) processes IP addresses, requests, device data and security logs across its network for delivery and attack prevention. It may set security cookies.',
                'Apple or Google, if you sign in with them. The next section explains what happens then.',
                'Third-party players: if a link page contains video or music from YouTube, Vimeo, Spotify, Apple, SoundCloud, TikTok or Twitch, or a creator’s page shows a live stream from Twitch, YouTube or Kick, that provider receives your IP address and may set its own cookies. The player only loads when you tap it.',
                'Authorities, where the law requires it.',
              ],
            },
            'We don’t sell data and we don’t show ads.',
            `Alongside Switzerland and Germany, these services may process data in Ireland, the US and, for Shield, Canada. Where adequate protection is absent, transfers require appropriate safeguards such as Swiss-adapted standard clauses or a legal exception. The Swiss-U.S. Data Privacy Framework covers only certified recipients within its scope. Request details at ${contact}.`,
          ],
        },
        {
          title: 'Signing in with Apple or Google',
          body: [
            'Both are optional. You can just as well sign in with a link by email or a passkey.',
            'If you choose Apple or Google, their page opens. The provider learns that you are signing in to Ovateo and sees technical details such as your IP address. [Apple’s privacy policy](https://www.apple.com/legal/privacy/) and [Google’s privacy policy](https://policies.google.com/privacy) apply to this.',
            {
              list: [
                'From Google we receive the identifier of your Google Account, your email address, whether it is verified and, for a company account, its domain.',
                'From Apple we receive the identifier of your Apple Account for Ovateo, your email address, whether it is verified, and a token that lets us end the connection later. If you hide your address, we only receive Apple’s forwarding address.',
                'We do not request your name, picture, contacts, calendar or files. We never see your password.',
              ],
            },
            'We use these details only to create your account, recognise you and send you emails from Ovateo. The basis is our contract with you. We store the identifier and the time of the connection, for a new account also the email address, and for Apple the token, encrypted. We do not store any token from Google.',
            'If the provider does not run your mailbox itself, we send you a sign-in link to be safe and do not connect anything.',
            'We use Apple and Google sign-in details only to manage your account and related communications. We never sell them or use them for advertising or AI training. The email sharing rules above apply.',
            'Ovateo’s use of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.',
            {
              list: [
                'If you delete your Ovateo account, we delete the identifier and the token and revoke the access at Apple.',
                'You can end the connection yourself at any time, at [Google under “Connections”](https://myaccount.google.com/connections) or [in the settings of your Apple Account](https://support.apple.com/102571).',
                'If you end it at Apple, we sign you out everywhere and delete the connection. Your Ovateo account remains. With a hidden address, our emails then no longer reach you. So if you no longer want to use Ovateo, delete [your account](/konto/datenschutz) first.',
              ],
            },
          ],
        },
        {
          title: 'Linked channels on Twitch, YouTube and Kick',
          body: [
            'Creators can choose to link their channels. They give permission directly on the platform.',
            {
              list: [
                'We store the channel’s identifier, name and address, the permissions granted and the platform’s access token, encrypted.',
                'All three tell us whether the channel is live, and the title and start of the stream. We show this on the creator’s page.',
                'Twitch and Kick send us new followers, subscriptions and Bits or Kicks sent, with the person’s name on the platform. The creator can show them as an alert in the stream. We delete these events after 14 days and the alerts after 30 days.',
                'If the creator turns on the chat command, we receive the chat messages and check whether one of them is the command. We don’t store messages or names in doing so.',
              ],
            },
            'For YouTube, Ovateo uses the YouTube API Services and only reads which channel belongs to the account and whether it is live. [Google’s privacy policy](https://policies.google.com/privacy) applies. For this data too, we follow the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements. We do not sell it, do not use it for advertising and do not train artificial intelligence with it.',
            'If the creator unlinks the channel in the studio or deletes their account, we immediately delete the access and the channel’s details. They can also withdraw access on the platform, at Google under [“Connections”](https://myaccount.google.com/connections).',
          ],
        },
        {
          title: 'Discord servers',
          body: [
            'Creators can connect their Discord server. As a member, joining is voluntary, and you sign in to Discord to do so.',
            {
              list: [
                'From the creator we store the server’s identifier and name and the roles they assign to their tiers.',
                'From you we store the identifier and name of your Discord account and which servers you joined through Ovateo. We return the access Discord gives us for joining right afterwards.',
                'Discord learns that you join the server and which role you have there. Depending on its settings, people on the server can see your role and therefore your tier.',
              ],
            },
            'If you disconnect Discord under “Memberships” or delete your account, we remove your roles and delete these details. Discord also processes data in the USA, and [Discord’s privacy policy](https://discord.com/privacy) applies.',
          ],
        },
        {
          title: 'Checking uploads',
          body: [
            `Malware checks run on our server. Once activated, [Shield by Project Arachnid](https://projectarachnid.com/en/) receives images and videos in Canada to detect known child abuse material. Private message attachments are excluded from Shield. A match may automatically block a file. You may state your case and request human review at ${contact}.`,
            'Our moderators look at reported content and random samples. They only read private messages if someone in the conversation reports them.',
          ],
        },
        {
          title: 'Cookies and browser storage',
          body: [
            {
              table: [
                ['Name', 'What for'],
                [
                  'session, csrf',
                  'Sign-in and request protection for up to 400 days. Sessions expire after 30 inactive days.',
                ],
                ['locale', 'Remembers your language for one year'],
                ['sidebar', 'Remembers how you set up the sidebar for one year'],
                ['oauth_state, channel_state, discord_state, profile_state', '10 min'],
                ['visitor', 'Records the measurement choice for 24 hours.'],
                [
                  'Web app',
                  'A page for when you’re offline, the posts on your reading list, and whether this device gets notifications',
                ],
                ['Browser storage', 'Remembers drafts and where you want to go after signing in'],
              ],
            },
            'During a payment, Stripe sets its own cookies to detect fraud. There are no advertising cookies.',
            'You can block cookies and clear site storage, including your cart, in your browser. Essential functions may then be unavailable. Optional measurement can be turned off in [Privacy](/konto/datenschutz).',
          ],
        },
        {
          title: 'How long we keep data',
          body: [
            {
              list: [
                'Account data until you delete your account.',
                'Ended sessions for 30 days, sign-in links for one day after they expire.',
                'Receipts and accounting records for ten years, as Swiss law requires.',
                'Contact form requests for one year.',
                'Data exports for seven days.',
                'Watermarked copies for one day. The record of who downloaded which file until you delete your account or the file is deleted.',
                'Events from linked channels for 14 days, alerts created from them for 30 days.',
                'Account deletion takes at least 14 days. Open memberships, payouts and disputes may delay it. Records required by law and existing purchases may remain. Backups rotate periodically.',
              ],
            },
          ],
        },
        {
          title: 'Your rights',
          body: [
            'You can view, correct, take with you and delete your data. You can start an export or deletion yourself under [Account, Privacy](/konto/datenschutz). You can also object to processing or have it restricted.',
            `For access, correction, objections or withdrawal of consent, write to ${contact}. Access is generally free and provided within 30 days.`,
            'You can lodge a complaint with the [Federal Data Protection and Information Commissioner](https://www.edoeb.admin.ch), or in the EU with the supervisory authority where you live.',
          ],
        },
        {
          title: 'Minimum age',
          body: [
            'Ovateo is for people aged 16 and over. If we learn that an account belongs to a younger person, we delete it.',
          ],
        },
      ],
    },
    inhaltsrichtlinie: {
      title: 'Content policy',
      lead: 'It applies to everything on Ovateo: posts, files, messages, comments, profiles and offers. It also applies to content made with artificial intelligence.',
      sections: [
        {
          title: 'What is allowed',
          body: [
            'You may publish and sell your own content if you hold all the necessary rights. Describe every offer so that fans know what they will get before they buy. Label paid advertising.',
            'Respect privacy and obtain consent before recording calls. Label realistic synthetic media that could mislead. Impersonation, grooming, threats, exposing private details, phishing and attempts to bypass access controls are prohibited.',
          ],
        },
        {
          title: 'What is prohibited',
          body: [
            {
              list: [
                'Pornography, sexually explicit content, sexual services and nudity',
                'Any sexualised depiction of people under 18',
                'Recordings of people without their consent',
                'Content, music, software or licence keys without the necessary rights',
                'Calls for violence, hate, harassment and instructions for crimes',
                'Gambling, raffles and competitions with an entry fee and a prize',
                'Investment promises, pyramid schemes and “get rich quick” offers',
                'Medical cure claims and the sale of medicines, drugs, tobacco or weapons',
                'Sale of crypto assets or in-game currency',
                'Dating and escort services',
                'Fundraising and payments unrelated to your content',
                'Misleading offers and fake reviews',
                'Malware',
              ],
            },
            '[Stripe’s list of prohibited and restricted businesses](https://stripe.com/legal/restricted-businesses) applies as well.',
          ],
        },
        {
          title: 'Age',
          body: [
            'Creators under 18 need their legal guardian’s consent and may not offer paid messages, attachments, custom requests, question rounds, video calls or group sessions for a fee.',
          ],
        },
        {
          title: 'How we check',
          body: [
            {
              list: [
                'Stripe verifies the identity of every creator before paid offers become visible.',
                'We review reports and samples. Automated checks can block files, subject to human review on request.',
                'We look at the page before the first payout.',
              ],
            },
          ],
        },
        {
          title: 'Reporting content',
          body: [
            'Report public content without an account using your email address. Report private messages in the conversation. We aim to review child safety and illegal content within 24 hours, copyright, harassment, fraud and adult content within 72 hours, and other reports within 7 days.',
            'If something infringes your copyright, choose “Copyright” in the [report form](/melden). We will then ask for the details we need.',
          ],
        },
        {
          title: 'What happens after a violation',
          body: [
            {
              table: [
                ['Violation', 'Consequence'],
                ['Minor, first time', 'We block the content.'],
                ['Repeated', 'We suspend the account temporarily and put payouts on hold.'],
                [
                  'Serious, such as sexual content, fraud or violence',
                  'We suspend the account immediately and permanently.',
                ],
                [
                  'Sexualised depiction of minors',
                  'We suspend immediately and permanently and report it to the responsible authority.',
                ],
              ],
            },
            `The person affected receives the reasons by email and can appeal within 14 days: ${contact}. A human reviews every appeal. In the case of crimes, we may leave out the reasons.`,
          ],
        },
      ],
    },
    nutzungsbedingungen: {
      title: 'Terms of use',
      lead: 'What applies when you use Ovateo as a fan or as a creator.',
      sections: [
        {
          title: '1. Who the contract is with',
          body: [
            `Ovateo is run by ${operator}. By creating an account or making your first purchase, you enter into a contract with us.`,
            `The seller for orders placed at Ovateo checkout is ${operator}. Creators supply the content, goods or services. Contact us about delivery, access or defects.`,
          ],
        },
        {
          title: '2. Your account',
          body: [
            'You must be at least 16 years old and give correct information. Protect access to your email inbox, because you use it to sign in. Don’t share your account.',
            'If you buy as a guest, we create an account for your email address so you can find your purchases again.',
            'Creators under 18 need their legal guardian’s consent and may not offer paid messages, attachments, custom requests, question rounds, video calls or group sessions for a fee.',
          ],
        },
        {
          title: '3. Buying',
          body: [
            'Check and correct your order before confirming. Your order is binding on submission. We accept it by confirming payment or granting access and send an electronic confirmation.',
            'The price shown is the final price. Depending on your card, your bank may charge its own fees. Payments are processed by Stripe.',
            'Purchased content is for your personal use. You may not pass it on, resell it or show it publicly unless the creator allows it.',
            'If a creator archives a post or product, you keep your access. If we have to block something you bought for legal reasons, you can ask for a refund.',
            'For goods and custom work, the selected variant, lead time, shipping or collection terms apply. Import charges may apply. Track deliveries, request returns or stop optional monthly parcels in [Orders](/bestellungen). Parcels depend on active paid membership and stock. Shipping is included for these parcels.',
          ],
        },
        {
          title: '4. Memberships',
          body: [
            {
              list: [
                'A membership runs for one month or one year and renews until you cancel.',
                'You can cancel at any time under [Memberships](/mitgliedschaften). You keep access until the end of the paid period.',
                'You can pause it for 1 to 3 months. During that time you pay nothing and have no access.',
                'If a payment fails, we let you know and try again. Your access continues for 7 days and is then suspended. After 21 days without payment, the membership ends.',
                'If the creator changes the price of a tier, you keep your current price.',
                'Unless cancelled before the displayed trial ends, a free trial becomes a paid subscription at the stated price. Gifts, rentals and time passes do not renew automatically.',
              ],
            },
          ],
        },
        {
          title: '5. Right of withdrawal',
          body: [
            'Swiss law generally provides no automatic right to withdraw from online purchases. Statutory rights for defects and agreed cancellation rights remain. Where EU consumer law applies, the withdrawal period is generally 14 days from receipt of goods or conclusion of a service or digital content contract.',
            'Custom-made goods may be exempt. For paid digital content, early loss of this right requires performance to begin with express consent, acknowledgment of the loss and the required confirmation. Services generally require full performance, express consent and acknowledgment.',
            `To withdraw, send a clear statement to ${contact} or our postal address. Where applicable, return goods within 14 days. We generally reimburse within 14 days by the original method, subject to receipt of the goods or proof of dispatch.`,
          ],
        },
        {
          title: '6. Refunds',
          body: [
            `If something doesn’t work or something that was announced is missing, contact the creator or ${contact}. The creator or we can refund a purchase in full or in part. After a full refund, your access ends.`,
          ],
        },
        {
          title: '7. Paid messages and tips',
          body: [
            'For a paid message, you see before buying by when the creator has to reply. If they don’t reply in time, you automatically get the full amount back.',
            'Tips are voluntary and you receive nothing in return. They are not donations for tax purposes.',
            'We refund unanswered paid forum questions three days after the round ends and custom requests withdrawn before acceptance, declined or not delivered on time.',
            'Cancel calls or group seats free of charge before the stated deadline. We refund if the creator cancels or has not joined by halfway through. A customer no-show alone does not qualify for a refund.',
          ],
        },
        {
          title: '8. Also for creators: your page',
          body: [
            'Creators need an approved payout account and identity checks for paid offers. The [Stripe Connected Account Agreement](https://stripe.com/legal/connect-account) applies.',
            'Your content remains yours. You allow us to store, convert, display and sell it on your behalf for as long as it is on Ovateo or buyers have access to it.',
            'If you link a channel, the platform’s rules still apply there, for YouTube the [YouTube Terms of Service](https://www.youtube.com/t/terms). You decide what your channel answers to the chat command.',
            'You confirm that you hold all the necessary rights and you follow the [content policy](/inhaltsrichtlinie). If third parties make claims against us because of your content, you are liable for them if the infringement was your fault.',
          ],
        },
        {
          title: '9. Platform fees and payouts',
          body: [
            {
              table: [
                ['What', 'Fee'],
                ['Sales on the Standard plan', '5%'],
                ['Sales on the Pro plan, CHF 39 per month', '2%'],
                ['Sales on the Premium plan, CHF 99 per month', '1%'],
                ['Sales on the Business plan, CHF 149 per month', '0%'],
                ['Tips', '0%'],
                ['Stripe processing fees', 'Actual cost without markup'],
              ],
            },
            'We charge a paid plan every month in advance. You can cancel it at any time, effective at the end of the paid month. An upgrade applies right away and costs the difference for the rest of the month; a downgrade applies from the next charge.',
            {
              list: [
                'Your share goes to your Stripe account and from there to your bank account on the schedule you choose.',
                'In the first 90 days after your first payment, we transfer with a delay of 7 days. We look at your page before the first payout.',
                'For paid messages, you receive your share after you reply.',
                'For refunds and chargebacks, we deduct your share again.',
                'You receive a statement every month. You take care of your own taxes and social contributions.',
              ],
            },
            'You can archive posts and products that have been sold but not delete them, so buyers keep their access.',
            'Fees exclude tax and net postage. Manage plans in the [studio](/studio/tarif). Agreed revenue shares apply at payment. Creators must secure rights, fulfil orders and protect customer data.',
          ],
        },
        {
          title: '10. Rules and suspensions',
          body: [
            'The [content policy](/inhaltsrichtlinie) applies to everyone. It is also prohibited to disrupt the technology, bypass the protection of content or collect other people’s data automatically.',
            'If there is a violation, we can block content and accounts and put payouts on hold until the case is resolved. You receive the reasons and can appeal.',
          ],
        },
        {
          title: '11. Availability and liability',
          body: [
            'We make sure that Ovateo runs reliably but cannot promise uninterrupted operation.',
            'Our liability is unlimited for intent, gross negligence and personal injury. Otherwise it is limited to foreseeable damage, as far as the law allows. Your statutory rights in case of defects remain unaffected.',
          ],
        },
        {
          title: '12. Closing your account',
          body: [
            'You can delete your account at any time under [Account, Privacy](/konto/datenschutz). Cancel active memberships first. If you have a page, it stops selling once you ask for deletion, and its memberships end after the time already paid for. Your buyers keep what they bought individually. We keep receipts for as long as the law requires.',
            'We can end the contract with 30 days’ notice, or immediately in the case of serious violations. We pay out any balance you are owed as a creator once open refunds and chargebacks are settled.',
          ],
        },
        {
          title: '13. Changes',
          body: [
            'If we make significant changes to these terms, we tell you by email at least 30 days in advance. If you don’t agree, you can close your account before then.',
          ],
        },
        {
          title: '14. Law and jurisdiction',
          body: [
            'Swiss substantive law applies where a choice of law is permitted. Mandatory consumer protections remain in force. Statutory rules of jurisdiction apply, including mandatory consumer venues.',
          ],
        },
      ],
    },
  },
  contents: 'Contents',
}));
