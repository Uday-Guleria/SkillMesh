import { useState } from "react";
import { api } from "./api";

export default function AccountCode({ email: initialEmail = "", verify = false, onDone }) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const path = "/auth/" + (verify ? "verification" : "recovery");
  async function submit(e) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try {
      await api.post(path + (sent ? "/confirm" : "/request"), { ...fields, email });
      if (sent) onDone();
      else { setSent(true); setMessage("Check your inbox for a code. It expires in 15 minutes."); }
    } catch (err) { setMessage(err.message); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="form-grid">
    {!verify && <label>Email address<input type="email" required readOnly={sent} value={email} onChange={e => setEmail(e.target.value)} /></label>}
    {sent && <label>Email code<input name="code" autoComplete="one-time-code" required /></label>}
    {sent && !verify && <label>New password<input name="password" type="password" minLength={6} maxLength={72} autoComplete="new-password" required /></label>}
    <button disabled={busy} className="btn btn-primary">{sent ? (verify ? "Confirm email" : "Save new password") : (verify ? "Verify email address" : "Send reset code")}</button>
    {sent && <button type="button" disabled={busy} onClick={() => { setSent(false); setMessage(""); }}>Request another code</button>}
    <p role="status">{message}</p>
  </form>;
}
