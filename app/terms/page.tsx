import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms" };

const sections = [
  {
    title: "Your account",
    points: [
      "You must be 18 or older to create an account.",
      "Use your real name and date of birth. NGOs and certificates rely on them.",
      "Keep your password to yourself. One person, one account.",
    ],
  },
  {
    title: "How to behave",
    points: [
      "Treat volunteers, NGO staff and the people you meet at events with respect.",
      "Do not send spam, collect other people’s details or pretend to be someone else.",
      "Do not claim hours you did not give.",
    ],
  },
  {
    title: "If you represent an NGO",
    points: [
      "You must have the NGO’s permission, and everything you send us must be true.",
      "Describe the work honestly, keep volunteers safe and name someone who is in charge at every event.",
      "Never hold an event at a private home.",
      "Until three of your events have taken place, we check each new one before it is public. After that, if you cancel an event, everyone can read the reason you give.",
      "Upload only pictures that belong to you. Ask people before you show their faces, and never show the face of a child.",
      "Never ask volunteers for money, and use their details only for the event they joined.",
      "Answer complaints, and tell us when the NGO’s details change.",
    ],
  },
  {
    title: "What VolunteerHub does and does not do",
    points: [
      "We check an NGO’s registration before it can post. We do not run the events. The NGO does.",
      "Volunteering here is unpaid. It is not a job and does not promise one.",
      "We can suspend an account that breaks these terms or puts someone at risk.",
    ],
  },
];

export default function TermsPage() {
  return <LegalPage title="Terms" sections={sections} />;
}
