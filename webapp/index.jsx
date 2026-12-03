const React=window.React;
const {useEffect,useRef,useState}=React;
const ID='com.elevatorrobot.deployments';
const css=`
.er-deploy{height:100%;overflow:auto;padding:20px;background:var(--center-channel-bg);color:var(--center-channel-color);font-size:14px}
.er-deploy *{box-sizing:border-box}.er-deploy h2{margin:0 0 8px;font-size:23px}.er-deploy h3{font-size:16px;margin:0;overflow-wrap:anywhere}
.er-deploy p{line-height:1.55}.er-deploy .muted{font-size:12px;opacity:.75}.er-deploy .toolbar{display:flex;gap:10px;align-items:end;margin:20px 0}.er-deploy label{display:flex;flex-direction:column;gap:5px;flex:1;min-width:0}
.er-deploy select,.er-deploy input,.er-deploy button{font:inherit;color:inherit;background:var(--center-channel-bg);border:1px solid rgba(128,128,128,.4);border-radius:7px;padding:9px;min-width:0}
.er-deploy select{width:100%}.er-deploy button{cursor:pointer}.er-deploy button:disabled{opacity:.5;cursor:wait}.er-deploy button:focus-visible,.er-deploy a:focus-visible{outline:2px solid var(--link-color);outline-offset:3px}
.er-deploy a{color:var(--link-color)}.er-deploy .filters{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px}.er-deploy .empty,.er-deploy .error{border:1px solid rgba(128,128,128,.35);border-radius:10px;padding:18px;margin:18px 0}
.er-deploy article{border:1px solid rgba(128,128,128,.3);border-radius:10px;margin:12px 0;overflow:hidden}.er-deploy .report{display:block;width:100%;text-align:left;border:0;border-radius:0;padding:14px}.er-deploy .row{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:8px}
.er-deploy .badge{font-size:11px;font-weight:bold;padding:4px 6px;border-radius:5px;background:rgba(67,141,224,.18);white-space:nowrap}.er-deploy .SUCCEED{background:rgba(53,173,113,.2)}.er-deploy .FAILED{background:rgba(220,75,75,.2)}.er-deploy .CANCELLED{background:rgba(128,128,128,.2)}
.er-deploy .detail{padding:0 14px 16px}.er-deploy dl{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:12px 0}.er-deploy dt{font-size:11px;opacity:.75}.er-deploy dd{margin:3px 0 0;overflow-wrap:anywhere;font-size:12px}.er-deploy table{width:100%;font-size:12px;border-collapse:collapse;margin:18px 0}.er-deploy th,.er-deploy td{text-align:left;padding:7px 3px;border-bottom:1px solid rgba(128,128,128,.2)}
.er-deploy .body{overflow-wrap:anywhere;font-size:12px;line-height:1.6}.er-deploy .body pre{white-space:pre-wrap}.er-deploy .links{display:flex;gap:14px;flex-wrap:wrap;margin-top:14px;font-size:12px}.er-deploy .hint{padding:12px 0;border-top:1px solid rgba(128,128,128,.2);margin-top:20px}
@media(max-width:360px){.er-deploy{padding:12px}.er-deploy .filters{grid-template-columns:1fr}.er-deploy .row{align-items:flex-start;flex-wrap:wrap}}
`;
const when=(value)=>value?new Date(value).toLocaleString():'Not received';
function Markdown({text}){
    if(window.PostUtils)return window.PostUtils.messageHtmlToComponent(window.PostUtils.formatText(text,{atMentions:false}),true,{mentions:false,images:false});
    return <pre>{text}</pre>;
}
function Panel({store}){
    const [apps,setApps]=useState([]),[selected,setSelected]=useState(''),[data,setData]=useState(null);
    const [loading,setLoading]=useState(true),[error,setError]=useState(''),[branch,setBranch]=useState(''),[status,setStatus]=useState(''),[expanded,setExpanded]=useState('');
    const controller=useRef(null);
    const state=store.getState();
    const base=state.entities.general.config.SiteURL?new URL(state.entities.general.config.SiteURL).pathname.replace(/\/$/,''):'';
    async function request(path,signal){const r=await fetch(`${base}/plugins/${ID}/${path}`,{credentials:'same-origin',signal});const value=await r.json();if(!r.ok)throw Error(value.error||'Could not load deployments.');return value;}
    async function load(key){
        controller.current?.abort();const c=new AbortController();controller.current=c;setLoading(true);setError('');
        try{
            let appKey=key;
            if(!appKey){const result=await request('apps',c.signal);if(c.signal.aborted)return;setApps(result.apps);appKey=result.apps[0]?.key||'';setSelected(appKey);}
            if(appKey){const result=await request(`reports?app=${encodeURIComponent(appKey)}`,c.signal);if(c.signal.aborted)return;setData(result);}
            else setData(null);
        }catch(e){if(e.name!=='AbortError')setError(e.message);}finally{if(controller.current===c)setLoading(false);}
    }
    useEffect(()=>{load('');return()=>controller.current?.abort();},[]);
    const reports=data?.reports||[];
    const filtered=reports.filter(r=>(!branch||r.branch===branch)&&(!status||r.status===status));
    const switchApp=(key)=>{setSelected(key);setBranch('');setStatus('');setExpanded('');setData(null);load(key);};
    return <section className="er-deploy" aria-label="Deployment browser"><style>{css}</style>
        <h2>Deployments</h2><p className="muted">Your apps, build progress, and deployment history.<br/>Status as of each report’s timestamp. Refresh checks for new reports.</p>
        <div className="toolbar"><label>App<select aria-label="App" value={selected} onChange={e=>switchApp(e.target.value)} disabled={!apps.length}>{!apps.length&&<option>No available apps</option>}{apps.map(a=><option key={a.key} value={a.key}>{a.name}</option>)}</select></label><button disabled={loading} onClick={()=>load(selected)}>{loading?'Loading…':'Refresh'}</button></div>
        {error&&<div className="error" role="alert">{error}<p><button onClick={()=>load(selected)}>Retry</button></p></div>}
        {!loading&&!error&&!apps.length&&<div className="empty">No configured apps are available to your account. You need access to an app’s report channel.</div>}
        {!loading&&!error&&selected&&!reports.length&&<div className="empty"><h3>Waiting for the first report</h3><p>No Amplify deployment reports have arrived for this app yet. The reporting connection may still need setup.</p>{data?.app.channel_url&&<a href={`${base}${data.app.channel_url}`}>Open report channel</a>}</div>}
        {data&&reports.length>0&&<>
            <div className="filters"><label>Branch<select aria-label="Branch" value={branch} onChange={e=>setBranch(e.target.value)}><option value="">All branches</option>{[...new Set(reports.map(r=>r.branch))].map(b=><option key={b}>{b}</option>)}</select></label><label>Status<select aria-label="Status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(reports.map(r=>r.status))].map(s=><option key={s}>{s}</option>)}</select></label></div>
            <p className="muted">{filtered.length} deployments · checked {when(data.checked)}{data.truncated?' · recent 1,000 channel posts only':''}</p>
            {!filtered.length&&<p>No deployments match these filters.</p>}
            {filtered.map(r=><article key={r.post_id}>
                <button className="report" aria-expanded={expanded===r.post_id} onClick={()=>setExpanded(expanded===r.post_id?'':r.post_id)}>
                    <div className="row"><h3>{r.branch} · {r.job}</h3><span className={`badge ${r.status}`}>{r.status}</span></div>
                    <div className="muted">{r.fields.Commit} · {r.fields.Duration}<br/>Observed {when(r.observed)}</div>
                    <div className="muted" style={{marginTop:8}}>{expanded===r.post_id?'Hide details ↑':'View steps & details ↓'}</div>
                </button>
                {expanded===r.post_id&&<div className="detail">
                    <dl>{['Environment','Trigger','Started','Finished','Duration','Observed'].filter(k=>r.fields[k]).map(k=><div key={k}><dt>{k}</dt><dd>{r.fields[k]}</dd></div>)}</dl>
                    {r.steps.length>0&&<table><thead><tr><th>Step</th><th>Status</th><th>Time</th></tr></thead><tbody>{r.steps.map((s,i)=><tr key={`${s.name}-${i}`}><td>{s.name}</td><td>{s.status}</td><td>{s.duration}</td></tr>)}</tbody></table>}
                    <details><summary>Commit, failure context & report text</summary><div className="body"><Markdown text={r.body}/></div></details>
                    <div className="links"><a href={`${base}/_redirect/pl/${r.post_id}`}>Open report</a><a href={r.console_url} target="_blank" rel="noopener noreferrer">AWS console ↗</a>{data.app.site_url&&<a href={data.app.site_url} target="_blank" rel="noopener noreferrer">Open app ↗</a>}</div>
                </div>}
            </article>)}
        </>}
        <p className="muted hint">Tip: type <code>/deployments</code> to open this panel. <code>/deployments {selected||'app-key'}</code> gives a private summary, including on mobile.</p>
    </section>;
}
class Deployments{
    initialize(registry,store){
        const rhs=registry.registerRightHandSidebarComponent(()=> <Panel store={store}/>, 'Deployments');
        const open=()=>store.dispatch(rhs.showRHSPlugin);
        registry.registerChannelHeaderButtonAction(<span role="img" aria-label="Deployments">🚀</span>,open,'Deployments','Browse app deployments');
        registry.registerMainMenuAction('Deployments',open);
        registry.registerSlashCommandWillBePostedHook((message,args)=>{if(message.trim()==='/deployments'){open();return {};}return {message,args};});
    }
}
window.registerPlugin(ID,new Deployments());
