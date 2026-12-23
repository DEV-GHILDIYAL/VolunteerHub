"use client";

import { useState } from "react";
import { Form, TextArea } from "@/components/form";
import { then } from "@/lib/auth-client";
import { closeReport, reopenList, suspendPerson } from "../actions";

const here = "/admin/reports";
const button = "min-h-11 cursor-pointer rounded-full border border-control px-5 font-semibold hover:bg-subtle";

export function ReportTools({ id, isPerson, suspended, attendanceOf }: { id: string; isPerson: boolean; suspended: boolean; attendanceOf?: string }) {
  const [open, setOpen] = useState<"answer" | "suspend" | "list">();
  if (!open) {
    return (
      <div className="mt-4 flex flex-wrap gap-3">
        <button type="button" className={button} onClick={() => setOpen("answer")}>
          Answer and close
        </button>
        {isPerson && (
          <button type="button" className={button} onClick={() => setOpen("suspend")}>
            {suspended ? "End the suspension" : "Suspend this volunteer"}
          </button>
        )}
        {attendanceOf && (
          <button type="button" className={button} onClick={() => setOpen("list")}>
            Open the attendance list again
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="mt-4 max-w-xl space-y-3">
      {open === "answer" && (
        <Form submit="Send the answer and close" onSubmit={then(here, (data) => closeReport(id, data))}>
          <TextArea label="Your answer" hint="The person who reported reads this. Do not name anyone else or say what others told you." name="text" maxLength={1000} />
        </Form>
      )}
      {open === "suspend" && (
        <Form submit={suspended ? "End the suspension" : "Suspend the account"} onSubmit={then(here, (data) => suspendPerson(id, !suspended, data))}>
          {!suspended && <p>They are logged out now, cannot log in, and lose their places at coming events.</p>}
          <TextArea label="Why?" hint="Only for our log." name="text" maxLength={1000} rows={3} />
        </Form>
      )}
      {open === "list" && (
        <Form submit="Open it for 48 hours" onSubmit={then(here, () => reopenList(attendanceOf!))}>
          <p>The NGO gets an email and can correct the times. It does not hear who reported.</p>
        </Form>
      )}
      <button type="button" className={button} onClick={() => setOpen(undefined)}>
        Go back
      </button>
    </div>
  );
}
