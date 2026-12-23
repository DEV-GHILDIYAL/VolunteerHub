import "server-only";
import { createTransport, type Transporter } from "nodemailer";
import { safe } from "./letters";

let transport: Transporter | undefined;

type Email = { to: string; subject: string; text: string; button: string; url: string };

// Typed text is allowed only here: the title and NGO name of an event, to people with a confirmed address
// who joined or run it. Never in emails about sign-up, passwords or confirming an address: anyone can type
// someone else's address there, so it would let them send their own message through us.
export async function sendEmail({ to, subject, text, button, url }: Email): Promise<boolean> {
  if (!process.env.SMTP_URL || !process.env.MAIL_FROM) throw new Error("SMTP_URL and MAIL_FROM are required");
  transport ??= createTransport(process.env.SMTP_URL);
  try {
    await transport.sendMail({
      from: process.env.MAIL_FROM,
      to,
      subject,
      text: `${text}\n\n${button}:\n${url}\n\nVolunteerHub`,
      html: `<div style="max-width:480px;margin:0 auto;padding:24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.6;color:#1a2028">
<p style="font-size:20px;font-weight:bold;color:#17191c">VolunteerHub</p>
<p>${safe(text)}</p>
<p style="margin:24px 0"><a href="${safe(url)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#17191c;color:#ffffff;font-weight:bold;text-decoration:none">${safe(button)}</a></p>
</div>`,
    });
    return true;
  } catch (error) {
    // The full error can contain the person's address.
    console.error("Email was not sent:", (error as { code?: string }).code ?? "unknown error");
    return false;
  }
}
