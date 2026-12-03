import React from 'react';
import {createRoot} from 'react-dom/client';
window.React=React;
const root=createRoot(document.getElementById('root'));
let Panel;
const store={getState:()=>({entities:{general:{config:{SiteURL:location.origin}}}}),dispatch:()=>root.render(<Panel/>)};
window.registerPlugin=(_,plugin)=>plugin.initialize({
    registerRightHandSidebarComponent:(Component)=>{Panel=Component;return {showRHSPlugin:{type:'open'}};},
    registerChannelHeaderButtonAction:(_,open)=>{document.getElementById('open').onclick=open;},
    registerMainMenuAction:()=>{},
    registerSlashCommandWillBePostedHook:hook=>{window.slashHook=hook;},
},store);
