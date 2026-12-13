import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { useApp } from "../store";

export default function TeamChat({team,close}) {
  const { socket, me } = useApp();
  const [messages, setMessages] = useState([]);
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const box = useRef(null);
  const dialog = useRef(null);
  const url = "/board/"+team.id+"/chat";
  function merge(rows) {
    setMessages(old => [...new Map([...old,...rows].map(m=>[m._id,m])).values()]
      .sort((a,b)=>a._id.localeCompare(b._id)));
  }
  useEffect(()=>{
    const node = dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    let active = true;
    async function load() {
      try {
        const data = await api.get(url);
        if (active) { setError(""); merge(data.messages); setMore(data.more); }
      } catch(e) { if (active) setError(e.message); }
    }
    const receive = m=>{ if(m.team===team.id) merge([m]); };
    socket?.on("team:message",receive);
    socket?.on("connect",load);
    load();
    return ()=>{ active=false; socket?.off("team:message",receive); socket?.off("connect",load); };
  },[socket,url,team.id]);
  useEffect(()=>{ box.current.scrollTop=box.current.scrollHeight; },[messages.at(-1)?._id]);
  async function older(){
    try {
      const data = await api.get(url+"?before="+messages[0]._id);
      merge(data.messages); setMore(data.more);
    } catch(e){ setError(e.message); }
  }
  async function send(e){
    e.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    try {
      const {message}=await api.post(url,{text:draft});
      merge([message]); setDraft(""); setError("");
    } catch(e){ setError(e.message); }
    finally { setSending(false); }
  }
  return <dialog ref={dialog} className="team-dialog" aria-label="Team chat" onCancel={close}>
    <div className="chat-header"><strong>{team.name}</strong>
      <button className="btn btn-outline" onClick={close}>Close</button></div>
    <div className="chat-messages" ref={box} role="log">
      {more && <button className="text-link" onClick={older}>Load earlier messages</button>}
      {!messages.length && !error && <small>Start the conversation with your team.</small>}
      {messages.map(m=><div key={m._id} className={"message "+(m.sender===me.id?"mine":"")}>
        <small>{m.name}</small><p>{m.text}</p><time>{new Date(m.createdAt).toLocaleString()}</time>
      </div>)}
    </div>
    {error && <div role="alert">{error}</div>}
    <form className="chat-compose" onSubmit={send}>
      <input aria-label="Team message" autoFocus value={draft} disabled={sending} maxLength={2000} placeholder="Message your team" onChange={e=>setDraft(e.target.value)}/>
      <button className="btn btn-blue" disabled={sending || !draft.trim()}>Send</button>
    </form>
  </dialog>;
}
