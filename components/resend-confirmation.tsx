"use client";

import { useState } from "react";
import { post } from "@/lib/auth-client";
import { textButton } from "./form";

export function ResendConfirmation({ email }: { email: string }) {
  const [message, setMessage] = useState("");
  return (
    <>
      <button
        type="button"
        className={textButton}
        onClick={async () => {
          const { error } = await post("/send-verification-email", { email });
          setMessage(error ?? "If this email still needs confirming, a new link is on its way.");
        }}
      >
        Send the link again
      </button>
      <p role="status">{message}</p>
    </>
  );
}
