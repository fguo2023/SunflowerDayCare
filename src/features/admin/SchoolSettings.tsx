import { useState } from 'react';

export function SchoolSettings({
  address,
  onSave,
}: {
  address: string;
  onSave: (address: string) => void;
}) {
  const [draft, setDraft] = useState(address);
  const [feedback, setFeedback] = useState<'saved' | 'empty' | null>(null);

  return (
    <>
      <h1>School settings</h1>
      <form
        className="panel school-settings"
        onSubmit={(event) => {
          event.preventDefault();
          const nextAddress = draft.trim();
          if (!nextAddress) {
            setFeedback('empty');
            return;
          }

          onSave(nextAddress);
          setDraft(nextAddress);
          setFeedback('saved');
        }}
      >
        <label className="school-address-label" htmlFor="school-address">
          Daycare pickup address
        </label>
        <p className="pickup-status" id="school-address-help">
          Enter a sample address for the parent pickup view in this demo tab.
        </p>
        <textarea
          id="school-address"
          name="schoolAddress"
          rows={3}
          maxLength={300}
          required
          value={draft}
          aria-describedby="school-address-help"
          aria-invalid={feedback === 'empty'}
          onChange={(event) => {
            setDraft(event.currentTarget.value);
            setFeedback(null);
          }}
        />
        {feedback === 'empty' && <p role="alert">Enter a pickup address.</p>}
        {feedback === 'saved' && (
          <p role="status">Pickup address saved for this demo tab.</p>
        )}
        <button className="primary-button" type="submit">
          Save address
        </button>
      </form>
    </>
  );
}
