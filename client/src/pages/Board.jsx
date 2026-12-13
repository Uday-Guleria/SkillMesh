import { useState } from "react";
import { api } from "../api";
import { useApp } from "../store";
import { useAsync } from "../useAsync";
import Heading from "../components/Heading";
import TeamChat from "./TeamChat";
import "./board.css";

function Editor({ publish, busy }) {
  const [kind, setKind] = useState("Project");
  const event = kind === "Hackathon";
  function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    data.skills = data.skills.split(",").map(s => s.trim()).filter(Boolean);
    if (data.deadline) data.deadline = new Date(data.deadline).toISOString();
    for (const key of ["location","deadline","url"]) if (!data[key]) delete data[key];
    publish(data);
  }
  return <form className="panel form-grid board-editor" onSubmit={submit}>
    <label>Listing type<select className="field" name="kind" value={kind} onChange={e=>setKind(e.target.value)}>
      <option>Project</option><option>Hackathon</option>
    </select></label>
    <label>{event ? "Hackathon name" : "Project name"}<input className="field" name="name" required maxLength={70}/></label>
    <label className="wide">What will your team build?
      <textarea className="field" name="goal" rows={3} required maxLength={400} placeholder="Describe your idea and the roles you need."/>
    </label>
    <label>Required skills<input className="field" name="skills" required placeholder="Java, React, Figma"/></label>
    <label>Applications close (local time){!event && " · optional"}<input className="field" name="deadline" type="datetime-local" required={event}/></label>
    <label>Location{!event && " · optional"}<input className="field" name="location" required={event} maxLength={90} placeholder="Online or city"/></label>
    <label>Website · optional<input className="field" name="url" type="url" pattern="https://.*" placeholder="https://" maxLength={500}/></label>
    <div className="board-row wide"><button disabled={busy} className="btn btn-blue">Publish & create team</button>
      <small>All signed-in members can see this listing.</small></div>
  </form>;
}

function Listing({ item: x, run, busy, chat }) {
  const closed = !x.open || x.expired;
  const path = "/board/" + x.id;
  const review = (id,status) => run(api.post(path+"/review",{id,status}),"Application "+status);
  return <article className="panel listing">
    <div className="board-row">
      <span className="eyebrow">{x.kind} / {closed ? "Closed" : "Recruiting"}</span>
      {!x.member && <strong className="match-score">{x.score}% match</strong>}
    </div>
    <h2>{x.name}</h2>
    <small>By {x.host} · {x.count} {x.count===1?"member":"members"}{x.location && " · "+x.location}</small>
    <p>{x.goal}</p>
    <div className="skill-tags">{x.skills.map(s=><span className={"tag "+(x.shared.includes(s)?"shared":"")} key={s}>{s}</span>)}</div>
    {!x.member && <details><summary>Why this match?</summary>
      <p>You match {x.shared.length} of {x.skills.length} skills. Skill coverage contributes 60%, profile text 25% and related topics 15%.</p>
    </details>}
    {x.deadline && <small>{x.expired?"Closed":"Apply by"} {new Date(x.deadline).toLocaleString()}</small>}
    {x.url && <a href={x.url} target="_blank" rel="noopener noreferrer">Visit {x.kind.toLowerCase()} website ↗</a>}
    <div className="board-row listing-actions">
      {x.member ? <button className="btn btn-blue" onClick={()=>chat(x)}>Team chat</button>
        : x.status ? <strong>Application {x.status}</strong>
        : closed ? <small>Applications closed</small>
        : <details><summary>Apply to join</summary>
          <form onSubmit={e=>{e.preventDefault(); run(api.post(path+"/apply",{pitch:e.currentTarget.pitch.value}),"Application sent");}}>
            <textarea className="field" aria-label="Application pitch" name="pitch" required maxLength={500} placeholder="What can you contribute?"/>
            <button disabled={busy} className="btn btn-blue">Send application</button>
          </form>
        </details>}
      {x.owner && !x.expired && <button disabled={busy} className="btn btn-outline" onClick={()=>run(api.patch(path,{open:!x.open}),"Recruitment updated")}>
        {x.open?"Close":"Reopen"} applications</button>}
    </div>
    {x.owner && <details><summary>Review applications ({x.applications.length})</summary>
      {!x.applications.length && <p>No pending applications.</p>}
      {x.applications.map(a=><section key={a.id}>
        <strong>{a.name} · {a.role}</strong><p>{a.skills.join(", ")}</p><p>{a.pitch}</p>
        <div className="board-row">{["accepted","rejected"].map(status=>
          <button key={status} disabled={busy} className={"btn "+(status==="accepted"?"btn-blue":"btn-outline")} onClick={()=>review(a.id,status)}>
            {status==="accepted"?"Accept":"Reject"}</button>)}</div>
      </section>)}
    </details>}
  </article>;
}

export default function Board() {
  const { version, bump, toast } = useApp();
  const board = useAsync(()=>api.get("/board"),[version]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState(null);
  const [query, search] = useState("");
  const [kind, choose] = useState("");
  const [view, select] = useState("Recommended");
  async function run(request, message, created=false) {
    setBusy(true);
    try {
      await request;
      if (created) { setEditing(false); select("My listings"); search(""); choose(""); }
      toast(message); bump();
    } catch (e) { toast(e.message); }
    finally { setBusy(false); }
  }
  const items = (board.data?.items || []).filter(x=>{
    if (kind && kind!==x.kind) return false;
    if (view==="My listings" && !x.owner) return false;
    if (view==="My applications" && !x.status) return false;
    if (view==="Recommended" && (x.member || x.status || !x.open || x.expired)) return false;
    const text = [x.name,x.goal,x.location,x.host,...x.skills].join(" ").toLowerCase();
    return query.trim().toLowerCase().split(/\s+/).every(w=>text.includes(w));
  });
  if (view==="Recommended") items.sort((a,b)=>b.score-a.score);
  return <div className="board">
    <Heading title="Projects & hackathons" desc="Find an opening that fits your skills or recruit a team of your own."
      action={<button className="btn btn-primary" onClick={()=>setEditing(!editing)}>{editing?"Cancel":"+ New listing"}</button>}/>
    {editing && <Editor busy={busy} publish={data=>run(api.post("/board",data),"Listing published",true)}/>}
    <div className="toolbar">
      <input className="field" aria-label="Search listings" placeholder="Search by title, skill or location" value={query} onChange={e=>search(e.target.value)}/>
      <select aria-label="Listing type" value={kind} onChange={e=>choose(e.target.value)}>
        <option value="">All types</option><option value="Project">Projects</option><option value="Hackathon">Hackathons</option>
      </select>
      <select aria-label="View" value={view} onChange={e=>select(e.target.value)}>
        {["Recommended","All listings","My listings","My applications"].map(v=><option key={v}>{v}</option>)}
      </select>
      <button className="btn btn-outline" onClick={board.reload}>Refresh</button>
    </div>
    <div className="board-grid">
      {items.map(x=><Listing key={x.id} item={x} run={run} busy={busy} chat={setChat}/>)}
      {!items.length && <div className="empty-state">{board.error || (board.loading?"Loading listings…":"No listings here yet. Try another view or publish your own.")}</div>}
    </div>
    {chat && <TeamChat team={chat} close={()=>setChat(null)}/>}
  </div>;
}
