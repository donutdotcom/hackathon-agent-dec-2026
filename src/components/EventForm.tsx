// Shared by "New event" and "Edit event". Plain HTML on purpose.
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
}: {
  action: (formData: FormData) => Promise<void>;
  values?: EventFormValues;
  submitLabel: string;
}) {
  return (
    <form action={action}>
      <p><label>Event name<br /><input type="text" name="name" required defaultValue={values.name} /></label></p>
      <p><label>Date<br /><input type="date" name="event_date" required defaultValue={values.event_date} /></label></p>
      <p>
        <label>
          Venue (address, or software like Zoom)<br />
          <input type="text" name="venue" required defaultValue={values.venue} />
        </label>
      </p>
      <p>
        <label>
          Company goal: what you want attendees to get out of it (up to 500 characters)<br />
          <textarea name="company_goal" maxLength={500} rows={5} cols={60} defaultValue={values.company_goal ?? ""} />
        </label>
      </p>
      <fieldset>
        <legend>After the event (optional)</legend>
        <p>
          A question or message for attendees once the event is over. Ask for feedback, point them to a
          next step, or just thank them for coming. If it&apos;s a question, their answers show up on the event page.
        </p>
        <p>
          Examples: &quot;What was the best conversation you had tonight?&quot;, &quot;Thanks for coming! Slides and the
          recording are at example.com/recap&quot;, &quot;Want a 15-minute demo of our product? Reply yes and we&apos;ll set it up.&quot;
        </p>
        <p>
          <label>
            Question or message (up to 500 characters). Leave empty for a simple thank-you.<br />
            <textarea name="post_event_cta" maxLength={500} rows={4} cols={60} defaultValue={values.post_event_cta ?? ""} />
          </label>
        </p>
      </fieldset>
      <p><button type="submit">{submitLabel}</button></p>
    </form>
  );
}
