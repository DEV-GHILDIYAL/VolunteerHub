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
      "One cookie that keeps you logged in for up to 7 days. We use no advertising or tracking cookies.",
    ],
  },
  {
    title: "What we store when you register an NGO",
    points: [
      "The NGO’s details and the files you upload, to check that it is real.",
      "Your name, role and phone number, and the name and email of the person who handles complaints.",
      "Only you and our admins can open the files. We record each time someone opens one.",
      "Never upload an Aadhaar card. If we find one, we delete it.",
      "Files of an application that is never sent can be deleted after 30 days.",
    ],
  },
  {
    title: "What we store when an NGO posts an event",
    points: [
      "The event’s details, which everyone can see once it is published.",
      "The coordinator’s name and phone number, and the link of an online event. The NGO, our admins and volunteers with a confirmed place see these.",
      "A record of who created, changed or cancelled the event.",
    ],
  },
  {
    title: "What we store when you volunteer",
    points: [
      "Your city, state, causes, languages and free days, if you fill them in, to pick events for you. Only you see them.",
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
      "Feedback you write. The NGO and our admins read it without your name, but the NGO may guess who wrote it at a small event.",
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
      "You can ask for a copy of your data, a correction, or for your account to be deleted.",
      "The name and contact details of the person who handles these requests will be here before launch.",
    ],
  },
];

export default function PrivacyPage() {
  return <LegalPage title="Privacy notice" sections={sections} />;
}
