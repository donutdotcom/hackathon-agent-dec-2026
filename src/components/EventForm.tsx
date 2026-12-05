// Shared by "New event" and "Edit event".
import Link from "next/link";

export type EventFormValues = {
  name?: string;
  event_date?: string;
  venue?: string;
  company_goal?: string | null;
  post_event_cta?: string | null;
};

export function EventForm({
  action,
  values = {},
  submitLabel,
  cancelHref,
}: {
  action: (formData: FormData) => Promise<void>;
  values?: EventFormValues;
  submitLabel: string;
  cancelHref: string;
}) {
  return (
    <form action={action} className="card form">
      <label className="field">
        <span className="field-label">Event name</span>
        <input type="text" name="name" required defaultValue={values.name} placeholder="AI Builders Night" />
      </label>
      <div className="row" style={{ alignItems: "flex-start", gap: 20 }}>
        <label className="field" style={{ flex: "1 1 180px" }}>
          <span className="field-label">Date</span>
          <input type="date" name="event_date" required defaultValue={values.event_date} />
        </label>
        <label className="field" style={{ flex: "2 1 260px" }}>
          <span className="field-label">Venue</span>
          <input type="text" name="venue" required defaultValue={values.venue} placeholder="An address, or Zoom, YouTube Live…" />
        </label>
      </div>
      <label className="field">
        <span className="field-label">Company goal</span>
        <span className="field-hint">What you want attendees to get out of it. The agent uses this to pick intros. Up to 500 characters.</span>
        <textarea name="company_goal" maxLength={500} rows={4} defaultValue={values.company_goal ?? ""} />
      </label>
      <fieldset className="fieldset">
        <legend>After the event <span className="faint">(optional)</span></legend>
        <p className="field-hint">
          A question or message for attendees once the event is over. Ask for feedback, point them to a next step, or
          just thank them for coming. If it&apos;s a question, their answers show up on the event page.
        </p>
        <ul className="examples">
          <li>&ldquo;What was the best conversation you had tonight?&rdquo;</li>
          <li>&ldquo;Thanks for coming! Slides and the recording are at example.com/recap&rdquo;</li>
          <li>&ldquo;Want a 15-minute demo of our product? Reply yes and we&apos;ll set it up.&rdquo;</li>
        </ul>
        <label className="field">
          <span className="field-label">Question or message</span>
          <span className="field-hint">Up to 500 characters. Leave empty for a simple thank-you.</span>
          <textarea name="post_event_cta" maxLength={500} rows={3} defaultValue={values.post_event_cta ?? ""} />
        </label>
      </fieldset>
      <div className="form-actions">
        <button type="submit" className="btn btn-primary">{submitLabel}</button>
        <Link href={cancelHref} className="btn">Cancel</Link>
      </div>
    </form>
  );
}
