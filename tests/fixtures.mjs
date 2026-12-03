export const apps=[
    {key:'example',name:'Example App',app_id:'dexample',channel_id:'channel1',channel_url:'/team/channels/example',site_url:'https://example.com'},
    {key:'another',name:'Another app',app_id:'dsecond',channel_id:'channel2',channel_url:'/team/channels/another'},
];
export const reports=[
    {post_id:'p42',job:'#42',branch:'main',status:'SUCCEED',observed:1795881600000,received:1795881600000,
        fields:{Commit:'a1b2c3d4e5f6',Duration:'6m 41s',Environment:'PRODUCTION',Trigger:'RELEASE',Started:'2026-11-28 16:00:00 UTC',Finished:'2026-11-28 16:06:41 UTC',Observed:'2026-11-28 16:07:00 UTC'},
        steps:[{name:'BUILD',status:'SUCCEED',duration:'6m 28s'},{name:'DEPLOY',status:'SUCCEED',duration:'13s'},{name:'VERIFY',status:'SUCCEED',duration:'0s'}],
        body:'Commit: improve the application.\nAll build, deploy, and verification steps succeeded.',console_url:'https://us-east-1.console.aws.amazon.com/amplify/apps/dexample/branches/main/deployments/42'},
    {post_id:'p41',job:'#41',branch:'deploy/feature',status:'FAILED',observed:1795878000000,received:1795878000000,
        fields:{Commit:'b1c2d3e4f5a6',Duration:'1m 20s',Environment:'DEVELOPMENT',Trigger:'RELEASE'},
        steps:[{name:'BUILD',status:'FAILED',duration:'1m 20s'}],
        body:'Failure context: TypeScript compilation failed in the example fixture.',console_url:'https://us-east-1.console.aws.amazon.com/amplify/apps/dexample/branches/deploy%2Ffeature/deployments/41'},
];
export const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;font-family:system-ui;background:#20232a;color:#ddd;--center-channel-bg:#20232a;--center-channel-color:#ddd;--button-bg:#467edb;--button-color:white;--link-color:#80b0ff"><header style="padding:12px;font-size:12px">Local fixture preview · example data <button id="open">🚀 Deployments</button></header><main id="root" style="width:min(100%,480px);height:calc(100vh - 60px);margin:auto"></main></body></html>`;
