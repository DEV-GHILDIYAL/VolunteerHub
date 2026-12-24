import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy notice" };

const sections = [
  {
    title: "What we store when you sign up",
    points: [
      "Your name and email, to run your account and write to you about it.",
      "Your date of birth, only to check that you are 18 or older. It is never shown to anyone.",
      "Your password in a scrambled form that we cannot read.",
      "The time you accepted the terms.",
    ],
  },
  {
    title: "What we store when you log in",
    points: [
      "Your internet address and browser type, to protect your account and stop abuse.",
      "One cookie that keeps you logged in for up to 7 days. We use no advertising or tracking cookies. When a login ends, we delete its address and browser type.",
      "If you never confirm your email, we delete the sign-up after 30 days.",
    ],
  },
  {
    title: "What we store when you register an NGO",
    points: [
      "The NGO’s details and the files you upload, to check that it is real.",
      "Your name, role and phone number, and the name and email of the person who handles complaints.",
      "Only you and our admins can open the files. We record each time someone opens one.",
      "Never upload an Aadhaar card. If we find one, we delete it.",
      "Files of an application that is never sent are deleted after 30 days, and files of a rejected NGO after 90 days.",
    ],
  },
  {
    title: "What we store when an NGO posts an event",
    points: [
      "The event’s details, which everyone can see once it is published.",
      "The pictures it uploads. Everyone can see them once they are online. We make each one anew, so the place where a photo was taken, which phones hide in the file, is removed. A picture we refuse is deleted at once.",
      "The photos it adds after an event. Only the NGO, our admins and the people who came can see them, and they are deleted half a year after the event. Up to 5 can be public, after we have checked each one. Anyone can ask us to remove a photo, without an account, and it goes off the site at once.",
      "The coordinator’s name and phone number, and the link of an online event. The NGO, our admins and volunteers with a confirmed place see these.",
      "A record of who created, changed or cancelled the event.",
      "An event form that an NGO did not finish stays on that device for up to 3 days, without phone numbers. We do not get it.",
    ],
  },
  {
    title: "What we store when you volunteer",
    points: [
      "Your city, state, causes, languages, skills and free days, if you fill them in, to pick events for you. Only you see them.",
      "Your answers to the questions of an NGO. Only that NGO sees them, and we delete them a week after the event.",
      "Your phone number and an emergency contact, before you join your first event in person. Tell that person that you gave us their number.",
      "The NGO sees both only when you have a confirmed place at its event, and only until 7 days after it.",
      "What you write about support you need. Only the NGO of that event sees it, until 7 days after the event.",
      "Which events you joined or left. The NGO of an event sees the names of the people who joined. Other volunteers do not.",
    ],
  },
  {
    title: "What we store after an event",
    points: [
      "When you arrived and left, or that you did not come, as the NGO wrote it, and the hours that gives.",
      "Your certificates. Each has a long code. Anyone you give the code or link to sees your name, the event, the NGO, the date and the hours. We do not list certificates anywhere.",
      "Feedback you write. The NGO sees answers only in groups of five, mixed and without names. If fewer than five people answer, it sees nothing. Our admins can read every answer.",
    ],
  },
  {
    title: "What we store when you report something",
    points: [
      "What you wrote, what it is about, and that it was you. Only our admins see this. We do not tell the NGO or the volunteer who reported them.",
      "Our answer. A report stays after you delete your account, but without your name.",
    ],
  },
  {
    title: "Who sees it",
    points: [
      "We do not sell your details or use them for advertising.",
      "Companies that host the site, send its email and protect it from attacks handle data for us. They will be named here before launch.",
      "If you are under 18 and try to sign up, we do not save what you typed.",
    ],
  },
  {
    title: "Your choices",
    points: [
      "You can download a copy of your data and delete your account yourself, on your account page.",
      "When you delete your account, your name, contacts, hours, certificates and feedback go at once. Copies in our backups go when the backups do.",
      "If there is an open report about you, it keeps your name until an admin has answered it. If your NGO is suspended, we keep its name and registration number.",
      "If you ran an NGO that held events, its name and the titles of those events stay, because other people’s certificates show them. Everything about you goes.",
      "To correct something you cannot change yourself, send us a report.",
      "The name and contact details of the person who handles these requests will be here before launch.",
    ],
  },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy notice" sections={sections} />;
}
